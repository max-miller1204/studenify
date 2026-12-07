"use strict";

const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { pathToFileURL } = require("node:url");
const { enabled: tracing, trace } = require("./first-frame.cjs");

const PAGE = path.join(__dirname, "skeleton.html");
const BACKGROUND = { dark: "#141414", light: "#f5f5f3" };
const PAINTED = "new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))";

function pageQuery({ mode, status, frame }) {
	return { mode: mode === "light" ? "light" : "dark", status, ...(frame && { frame }) };
}

function isSkeletonPage(value) {
	try {
		const url = new URL(value);
		return url.protocol === "file:" && url.pathname === pathToFileURL(PAGE).pathname && !url.hash;
	} catch { return false; }
}

async function paintFirst(win, options) {
	let timer;
	const painted = new Promise((resolve) => {
		win.once("ready-to-show", resolve);
		timer = setTimeout(() => { trace("paintFirst fallback fired (1 s, no ready-to-show)"); resolve(); }, 1000);
	});
	trace("paintFirst own page load start");
	await win.loadFile(PAGE, { query: pageQuery(options) }).catch((error) => trace("paintFirst own page load failed", error.code));
	await painted;
	clearTimeout(timer);
	trace("paintFirst done");
}

const firstFrame = { fallbackMs: 500 };

async function opaqueWhenPainted(win, skeleton) {
	let timer;
	const ownFrame = win.webContents.executeJavaScript(PAINTED).then(() => true, () => false);
	const painted = await Promise.race([
		Promise.all([ownFrame, skeleton.painted]).then(([own, overlay]) => own && overlay),
		new Promise((resolve) => { timer = setTimeout(() => resolve(null), firstFrame.fallbackMs); }),
	]);
	clearTimeout(timer);
	trace(painted === null ? `opacity fallback fired (${firstFrame.fallbackMs} ms)` : painted ? "overlay painted while transparent" : "paint wait failed");
	if (win.isDestroyed()) return;
	win.setOpacity(1);
	trace("setOpacity(1)");
}

function tracePaint(contents, name) {
	if (!tracing) return;
	contents.executeJavaScript(PAINTED).then(() => trace("frame produced", name), () => trace("frame wait failed", name));
}

function hostLabel(origin) {
	const host = new URL(origin).hostname;
	if (host.startsWith("[")) return host.slice(1, -1);
	if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return host;
	return host.split(".")[0];
}

function coverWindow(win, { WebContentsView, session, mode, status, frame }) {
	const view = new WebContentsView({
		webPreferences: {
			session: session.fromPartition(`skeleton-${randomUUID()}`, { cache: false }),
			sandbox: true, contextIsolation: true, nodeIntegration: false,
		},
	});
	const contents = view.webContents;
	contents.on("will-navigate", (event) => event.preventDefault());
	contents.setWindowOpenHandler(() => ({ action: "deny" }));
	contents.on("will-attach-webview", (event) => event.preventDefault());
	view.setBackgroundColor("#00000000");
	const fit = () => {
		if (win.isDestroyed()) return;
		const { width, height } = win.contentView.getBounds();
		view.setBounds({ x: 0, y: 0, width, height });
	};
	fit();
	win.contentView.on("bounds-changed", fit);
	win.contentView.addChildView(view);
	trace("overlay attached");
	const block = (event) => event.preventDefault();
	const focus = () => { if (!contents.isDestroyed()) contents.focus(); };
	win.webContents.on("before-input-event", block);
	win.on("focus", focus);
	let removed = false;
	let gone;
	const goneFirst = new Promise((resolve) => { gone = () => resolve(false); });
	contents.once("destroyed", gone);
	const painted = Promise.race([goneFirst, contents.loadFile(PAGE, { query: pageQuery({ mode, status, frame }) })
		.then(() => { trace("overlay did-finish-load"); return contents.executeJavaScript(PAINTED); })
		.then(() => {
			if (removed || contents.isDestroyed()) return false;
			view.setBackgroundColor(BACKGROUND[mode] ?? BACKGROUND.dark);
			return true;
		}, () => false)]);
	void painted.then((value) => trace(value ? "overlay painted" : "overlay not painted"));
	function remove() {
		if (removed) return;
		removed = true;
		gone();
		trace("overlay removed");
		win.off("focus", focus);
		if (!win.isDestroyed()) {
			win.contentView.off("bounds-changed", fit);
			win.webContents.off("before-input-event", block);
			win.contentView.removeChildView(view);
		}
		if (!contents.isDestroyed()) contents.close();
	}
	win.once("closed", remove);
	return { reveal: remove, focus, painted };
}

module.exports = { PAGE, BACKGROUND, firstFrame, hostLabel, isSkeletonPage, paintFirst, tracePaint, opaqueWhenPainted, coverWindow };
