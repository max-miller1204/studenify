"use strict";

const { atOrigin } = require("./remote-server.cjs");

const CHANNEL = "lh:desktop-update";
const STATUS_CHANNEL = "lh:desktop-update-status";
const ACTIONS = new Set(["status", "check", "download", "install", "install-app", "everything", "ready", "later", "retry", "dismiss", "take-result"]);

function fromRemoteWindow(event, current) {
	const open = current();
	if (!open || open.win.isDestroyed()) return false;
	const contents = open.win.webContents;
	return event.sender === contents && event.senderFrame === contents.mainFrame && atOrigin(event.senderFrame.url, open.origin);
}

function registerDesktopUpdateIPC(ipcMain, { current, updateEverything, pageGeneration = () => 0 }) {
	ipcMain.handle(CHANNEL, async (event, action, ...extra) => {
		if (!fromRemoteWindow(event, current) || typeof action !== "string" || !ACTIONS.has(action) || extra.length > 0) throw new Error("Untrusted desktop request.");
		const from = () => {
			const { win } = current();
			return { win, generation: pageGeneration(win) };
		};
		if (action === "status") return updateEverything.status(from());
		if (action === "check") return void updateEverything.check();
		if (action === "download") return void updateEverything.download();
		if (action === "install-app") return void await updateEverything.installApp();
		if (action === "everything") return updateEverything.everything();
		if (action === "ready") return void updateEverything.ready(from());
		if (action === "later") return void updateEverything.later();
		if (action === "retry") return updateEverything.retry();
		if (action === "dismiss") return void updateEverything.dismiss();
		if (action === "take-result") return updateEverything.takeResult(from());
		return updateEverything.install();
	});
}

function createStatusPush({ current, updateEverything, pageGeneration = () => 0 }) {
	return function pushStatus() {
		try {
			const open = current();
			if (!open || open.win.isDestroyed()) return false;
			const frame = open.win.webContents.mainFrame;
			if (!frame || !atOrigin(frame.url, open.origin)) return false;
			frame.send(STATUS_CHANNEL, updateEverything.status({ win: open.win, generation: pageGeneration(open.win) }));
			return true;
		} catch {
			return false;
		}
	};
}

module.exports = { registerDesktopUpdateIPC, createStatusPush, fromRemoteWindow, CHANNEL, STATUS_CHANNEL };
