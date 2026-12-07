const { app, BrowserWindow, WebContentsView, Menu, ipcMain, nativeTheme, session, shell, dialog, safeStorage } = require("electron");
const { pickAttachmentPath } = require("./attachment-picker.cjs");
const { createChatGPT, fileStore } = require("./chatgpt.cjs");
const { attachChatGPTChild, trustedSender, chatGPTControl } = require("./chatgpt-ipc.cjs");
const { createSubscriptions, loadSubscriptionSDK } = require("./subscriptions.cjs");
const { attachSubscriptionChild, subscriptionControl } = require("./subscription-ipc.cjs");
const { desktopAPIHeaders, exchangeDesktopSession } = require("./desktop-api.cjs");
const { setTraceSink } = require("./first-frame.cjs");
const { createServerList } = require("./server-list.cjs");
const { createUpdateEverything } = require("./update-everything.cjs");
const { registerDesktopUpdateIPC, createStatusPush } = require("./update-everything-ipc.cjs");
const { createUpdateEverythingDialog } = require("./update-everything-dialog.cjs");
const { registerChatGPTSignInIPC } = require("./remote-chatgpt-ipc.cjs");
const { createUpdateActions } = require("./update-actions.cjs");
const { requestServer } = require("./remote-server.cjs");
const { openWebSubscriptionBrowser } = require("./web-subscription-browser.cjs");
const { randomBytes } = require("node:crypto");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const { URL } = require("node:url");

const SIDEBAR_AUTOCLOSE = 928;

const PRODUCT_NAME = "LearnHarness Nightly";

app.setName(process.env.LH_DEV_URL ? "LearnHarness" : PRODUCT_NAME);
const AUTH_FILE = () => path.join(app.getPath("userData"), "auth.json");
const DATA_DIR = () => path.join(app.getPath("userData"), "data");

const { normalizeAppearance, themeSourceFor, serverDataDir, readAppearance, chromeColors } = require("./appearance-chrome.cjs");
let appearance = normalizeAppearance(null);

function applyChrome(win) {
	if (win.isDestroyed()) return;
	const colors = chromeColors(appearance);
	win.setBackgroundColor(colors.color);
	if (process.platform !== "darwin") win.setTitleBarOverlay(colors);
}

function serverEntry() {
	return path.join(process.resourcesPath, "server", "standalone", "server.js");
}

if (process.argv.includes("--browser-service")) {
	const { waitForBrowserService } = require("./browser-service-readiness.cjs");
	const lifetime = new AbortController();
	const parentClosed = () => {
		lifetime.abort(new Error("browser-service parent IPC disconnected"));
		app.quit();
	};
	(async () => {
		try {
			if (!process.channel || !process.connected) throw new Error("browser-service requires connected parent IPC");
			process.once("disconnect", parentClosed);
			app.dock?.hide();
			const port = await freePort();
			app.commandLine.appendSwitch("remote-debugging-port", String(port));
			await app.whenReady();
			const win = new BrowserWindow({ show: false });
			await win.loadURL("about:blank");
			await waitForBrowserService(port, { signal: lifetime.signal });
			if (!lifetime.signal.aborted) console.log(`BROWSER_SERVICE_CDP ${port}`);
		} catch (err) {
			if (lifetime.signal.aborted) return;
			console.error("browser-service failed:", err);
			app.exit(1);
		}
	})();
} else {
	if (process.env.LH_DEV_URL) {
		app.setPath("userData", `${app.getPath("userData")}-dev`);
	}

	if (!app.requestSingleInstanceLock()) {
		app.quit();
	} else {
		app.on("second-instance", () => {
			const win = BrowserWindow.getAllWindows()[0];
			if (!win) reopenWindow?.();
			if (win) {
				if (win.isMinimized()) win.restore();
				win.focus();
			}
		});
		main();
	}
}

let serverProcess = null;
const windowLoaders = new WeakMap();
let chatgpt = null;
let chatgptChild = null;
let subscriptions = null;
let subscriptionChild = null;
let desktopAPISecret = null;
let desktopSessionToken = null;
let reopenWindow = null;
let localOrigin = null;
let lastLocalOrigin = null;
let serverList = null;
const trustedAppWindows = new Set();

process.on("uncaughtException", (err) => {
	try {
		log(`uncaught: ${err?.stack ?? err}`);
	} catch {
	}
});

function freePort() {
	return new Promise((resolve, reject) => {
		const srv = net.createServer();
		srv.listen(0, "127.0.0.1", () => {
			const { port } = srv.address();
			srv.close(() => resolve(port));
		});
		srv.on("error", reject);
	});
}

setTraceSink((line) => log(line));
function log(line) {
	const stamp = new Date().toISOString();
	try {
		console.log(`[lh ${stamp}] ${line}`);
	} catch {
	}
	try {
		const dir = path.join(app.getPath("userData"), "logs");
		fs.mkdirSync(dir, { recursive: true });
		fs.appendFileSync(path.join(dir, "main.log"), `[${stamp}] ${line}\n`);
	} catch {
	}
}

function startServer(port) {
	return new Promise((resolve, reject) => {
		const child = spawn(
			process.execPath,
			process.platform === "darwin"
				? ["--require", path.join(process.resourcesPath, "server-title-guard.cjs"), serverEntry()]
				: [serverEntry()],
			{
				cwd: path.dirname(serverEntry()),
				env: {
					...process.env,
					ELECTRON_RUN_AS_NODE: "1",
					NODE_ENV: "production",
					PORT: String(port),
					HOSTNAME: "127.0.0.1",
					LH_DATA_DIR: DATA_DIR(),
					LH_AUTH_FILE: AUTH_FILE(),
					LH_DESKTOP_SERVER: "1",
					LH_DESKTOP_API_SECRET: desktopAPISecret,
				},
				stdio: ["ignore", "pipe", "pipe", "ipc"],
			},
		);
		serverProcess = child;
		chatgptChild = attachChatGPTChild(child, chatgpt);
		subscriptionChild = attachSubscriptionChild(child, subscriptions);
		const fwd = (buf) => buf.toString().trimEnd().split("\n").forEach((l) => l && log(`server: ${l}`));
		child.stdout.on("data", fwd);
		child.stderr.on("data", fwd);
		child.once("error", reject);
		child.once("close", (code, signal) => {
			log(`server exited (code=${code} signal=${signal})`);
			if (serverProcess !== child) return;
			serverProcess = null;
			disposeLocalBackend();
		});
		child.once("spawn", () => resolve(child));
	});
}

function waitUntilUp(url, child, tries = 150) {
	return new Promise((resolve, reject) => {
		const attempt = (n) => {
			if (serverProcess !== child || !child.connected) return reject(new Error("Bundled server stopped before startup completed."));
			const req = http.get(url, (res) => {
				res.resume();
				resolve(res.statusCode !== undefined);
			});
			req.setTimeout(1000, () => req.destroy());
			req.on("error", () => {
				if (n <= 0) reject(new Error(`server never answered on ${url}`));
				else setTimeout(() => attempt(n - 1), 200);
			});
		};
		attempt(tries);
	});
}

function disposeLocalBackend() {
	localOrigin = null;
	desktopAPISecret = null;
	desktopSessionToken = null;
	chatgptChild?.dispose();
	chatgptChild = null;
	subscriptionChild?.dispose();
	subscriptionChild = null;
	chatgpt?.close();
	chatgpt = null;
	subscriptions?.close();
	subscriptions = null;
}

function killServer() {
	const child = serverProcess;
	disposeLocalBackend();
	if (!child) return Promise.resolve();
	return new Promise((resolve) => {
		const force = setTimeout(() => child.kill("SIGKILL"), 3000);
		force.unref();
		child.once("close", () => { clearTimeout(force); resolve(); });
		child.kill("SIGTERM");
	});
}

const EXTERNAL_LINK_SCHEMES = new Set(["http:", "https:", "mailto:"]);
function openExternalLink(target) {
	let scheme = "unparseable";
	try {
		scheme = new URL(target).protocol;
	} catch { }
	if (EXTERNAL_LINK_SCHEMES.has(scheme)) {
		void shell.openExternal(target);
		return;
	}
	log(`external link blocked (scheme ${scheme.slice(0, 40)})`);
}

function createWindow(url, beforeLoad) {
	const win = new BrowserWindow({
		width: 1440,
		height: 900,
		title: PRODUCT_NAME,
		...(process.platform === "darwin"
			? { titleBarStyle: "hiddenInset", trafficLightPosition: { x: 16, y: 22.5 } }
			: {
				titleBarStyle: "hidden",
				titleBarOverlay: chromeColors(appearance),
				autoHideMenuBar: true,
			}),
		webPreferences: {
			contextIsolation: true,
			sandbox: true,
			nodeIntegration: false,
			...(process.env.LH_DEV_URL ? { additionalArguments: ["--lh-web-subscriptions"] } : {}),
			preload: path.join(__dirname, "preload.cjs"),
		},
		backgroundColor: chromeColors(appearance).color,
		show: false,
		minWidth: 640,
		minHeight: 600,
	});

	trustedAppWindows.add(win);
	win.once("closed", () => trustedAppWindows.delete(win));
	let appOrigin = url ? new URL(url).origin : undefined;
	const allowedOrigin = () => appOrigin;
	const allowedPermissions = new Set(["media", "clipboard-sanitized-write", "local-fonts"]);
	const fromOwnOrigin = (origin, permission) =>
		origin === allowedOrigin() && allowedPermissions.has(permission);
	session.defaultSession.setPermissionRequestHandler((_wc, permission, callback, details) => {
		const requestOrigin = details.requestingUrl ? new URL(details.requestingUrl).origin : null;
		callback(fromOwnOrigin(requestOrigin, permission));
	});
	session.defaultSession.setPermissionCheckHandler((_wc, permission, origin) => {
		return fromOwnOrigin(origin, permission);
	});

	win.webContents.on("will-navigate", (event, target) => {
		if (new URL(target).origin !== allowedOrigin()) {
			event.preventDefault();
			openExternalLink(target);
		}
	});
	win.webContents.setWindowOpenHandler(({ url: target }) => {
		openExternalLink(target);
		return { action: "deny" };
	});

	const load = (target) => {
		appOrigin = new URL(target).origin;
		return win.loadURL(target);
	};
	windowLoaders.set(win, load);
	beforeLoad?.(win);
	if (url) void load(url);
	win.webContents.on("did-finish-load", () => {
		win.webContents.send("lh:zoom", win.webContents.getZoomFactor());
	});
	win.webContents.on("before-input-event", (event, input) => {
		if (input.type !== "keyDown" || !(input.meta || input.control)) return;
		if (input.key === "=" || input.key === "+") zoomStep(win, +1);
		else if (input.key === "-") zoomStep(win, -1);
		else if (input.key === "0") applyZoom(win, 1);
		else return;
		event.preventDefault();
	});

	if (url) win.once("ready-to-show", () => win.show());
	return { win, load };
}

const ZOOM_LADDER = [0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];

/* ── Auto-update (T3 style: docs/specs/t3-style-updates.md, section 4) ────
 * Checks 15 s after launch and every 4 hours (gated by Settings' "Check for
 * updates automatically"), downloads ONLY when the user clicks Download,
 * installs ONLY when the user confirms Install (never on quit). Install
 * first re-checks: a release published since the download replaces it
 * (T3 Code's apps/desktop/src/updates/DesktopUpdates.ts rule).
 *
 * Nightlies discover the exact GitHub tag through nightly/latest.json.
 * macOS uses a Developer ID-signed app and the ZIP target (Squirrel.Mac).
 * Windows uses NSIS with differential downloads. Linux uses AppImage
 * or DebUpdater (6.8.9 supports deb; installation can request
 * administrator permission via the package manager - owner 2026-10-11).
 *
 * Hard rules:
 *  - DEV NEVER UPDATES: !app.isPackaged skips the updater entirely - the
 *    dev world runs `next dev` and has no signed bundle.
 *  - THE UPDATER CAN NEVER TAKE THE APP DOWN: every event and check is
 *    caught and logged (feed down, disk full, bad signature - all just
 *    log lines; the app keeps working, update or no update).
 *  - LH_UPDATE_FEED (env): overrides the baked GitHub feed with a generic
 *    local server - the pre-release verification drill (serve
 *    latest-mac.yml + zip + blockmap from any localhost HTTP dir and
 *    watch a real installed copy find/download/restart). Test-only seam.
 *
 * Release notes from nightly/latest.json or the default GitHub updater
 * become ReleaseNoteGroup[] (electron/release-notes.cjs)
 * for the pill; before installing they are saved to the data folder's
 * notes cache, which the What's new popup reads after the relaunch.
 *
 * Install path: we kill the child server FIRST - deterministic ordering:
 * the server lives inside the .app bundle Squirrel is about to replace
 * (extraResources), and before-quit alone would race the swap. */
const UPDATE_STARTUP_DELAY_MS = 15 * 1000;
const UPDATE_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;
const releaseNotes = require("./release-notes.cjs");
let autoUpdater = null;
const updateMachine = require("./update-machine.cjs");
// Observational only: this snapshot NEVER gates electron-updater's own work.
// The revision lets late subscribers reject an older in-flight IPC snapshot.
// T3's state (electron/update-machine.cjs): status, availableVersion,
// downloadedVersion, checkedAt, message, errorContext, canRetry, the offered
// version's notes, `downloadPercent` (0 to 100, or null when unknown, the
// sidebar's progress ring), and LearnHarness's `version` for its readers.
let updateState = updateMachine.createInitialUpdateState();
let offeredGroups = [];
let installing = false;
let quitRequested = false;
let activeAction = null;
// The running check's promise, so a Download click can wait for it (T3's admitAfterCheck).
let activeCheck = null;
let installWatch = null;
let serverStoppedForInstall = null;
// The install this launch didn't apply (T3's notAppliedVersion), from the install record.
let notAppliedVersion = null;
let installFailedNotice = 0;
let installNotice = null;
let installNotifies = false;
const shownNotices = new Set();
const reservedNotices = new Map();
const NOTICE_KEY = /^(?:install-failed:[1-9]\d{0,5}|not-applied:\d+\.\d+\.\d+(?:-[a-z]+\.\d{8}\.\d+)?)$/;

const currentNotice = (key) => key === (key.startsWith("install-failed:") ? `install-failed:${installNotice?.id}` : `not-applied:${notAppliedVersion}`);

function claimUpdateNotice(key, contents) {
	if (typeof key !== "string" || !NOTICE_KEY.test(key) || shownNotices.has(key) || !currentNotice(key)) return false;
	const holder = reservedNotices.get(key);
	if (holder && holder !== contents && !holder.isDestroyed?.()) return false;
	reservedNotices.set(key, contents);
	const release = () => { if (reservedNotices.get(key) === contents) reservedNotices.delete(key); };
	contents?.once?.("destroyed", release);
	contents?.once?.("did-start-navigation", release);
	return true;
}

function ackUpdateNotice(key, contents) {
	if (typeof key !== "string" || reservedNotices.get(key) !== contents) return false;
	reservedNotices.delete(key);
	shownNotices.add(key);
	return true;
}

function noticeInstallFailure(message) {
	if (!installNotifies) return;
	installNotifies = false;
	installFailedNotice += 1;
	installNotice = { id: installFailedNotice, message };
	setUpdateState({ ...updateState }, { notice: true });
}

const nowIso = () => new Date().toISOString();
const CHECK_FAILED = "Couldn’t check for updates. Try again later.";
const DOWNLOAD_FAILED = "Couldn’t download the update. Try again.";
const UPDATE_FAILED = "Something went wrong with the update. Try again later.";
const INSTALL_FAILED = "Couldn’t install the update.";

/**
 * An install that failed before the app quit, as T3's recoverFailedInstall (DesktopUpdates.ts:
 * 829-858, called from its updater-error handler at :1136-1144): only T3's install failure, so the
 * state stays "downloaded" with the install context and Install works again; the quit watch and
 * the install record go (it was never applied); and the bundled server stopped for the install
 * starts again, with the local window reloaded onto it.
 */
function recoverFailedInstall() {
	// T3's ownsRecovery: only the install that is still the active action recovers, once.
	if (!installing || activeAction !== "install") return;
	activeAction = null;
	if (installWatch) {
		clearTimeout(installWatch.timer);
		app.removeListener("before-quit", installWatch.markQuitting);
		installWatch = null;
	}
	installing = false;
	quitRequested = false;
	removeInstallRecord();
	setUpdateState(updateMachine.reduceOnInstallFailure(updateState, INSTALL_FAILED));
	updateEverything?.installFailed?.();
	const stopped = serverStoppedForInstall;
	serverStoppedForInstall = null;
	const notify = () => noticeInstallFailure(INSTALL_FAILED);
	// T3 restarts its backends once they stopped: the old child's close would otherwise dispose the
	// new backend, and two servers would share the data folder.
	if (stopped) {
		void stopped
			.then(() => restartLocalAfterFailedInstall())
			.catch((err) => log(`could not restart the server after a failed install: ${err?.message ?? err}`))
			.finally(notify);
	} else notify();
}

async function restartLocalAfterFailedInstall() {
	const url = await startLocalServer(new AbortController().signal);
	if (!desktopSessionToken || !localOrigin) throw new Error("The bundled server has no desktop session.");
	for (const win of trustedAppWindows) {
		if (win.isDestroyed()) continue;
		const load = windowLoaders.get(win);
		try {
			await win.loadURL("about:blank");
			await (load ? load(url) : win.loadURL(url));
		} catch { }
	}
}
const offeredNotes = () => releaseNotes.capGroups(offeredGroups);
const INSTALL_RECORD = () => path.join(app.getPath("userData"), updateMachine.INSTALL_RECORD_FILE);

function setUpdateState(next, { notice = false } = {}) {
	try {
		if (!notice) installNotice = null;
		const { installFailedNotice: _id, installFailedNoticeMessage: _message, ...rest } = next;
		updateState = {
			...rest,
			revision: updateState.revision + 1,
			...(notAppliedVersion ? { notAppliedVersion } : {}),
			...(installNotice ? { installFailedNotice: installNotice.id, installFailedNoticeMessage: installNotice.message } : {}),
		};
		for (const win of trustedAppWindows) {
			try {
				win.webContents.send("lh:update-status", updateState);
			} catch {
			}
		}
		// The remote window's page learns of it at once too (T3's emitState after each setState).
		pushRemoteStatus?.();
	} catch {
	}
}

function readInstallRecord() {
	try {
		const record = JSON.parse(fs.readFileSync(INSTALL_RECORD(), "utf8"));
		notAppliedVersion = updateMachine.resolveNotAppliedInstallVersion(record, app.getVersion());
	} catch {
		notAppliedVersion = null;
	}
	if (notAppliedVersion) log(`auto-update: the last update install did not apply (still ${app.getVersion()}, meant ${notAppliedVersion})`);
	else removeInstallRecord();
}

function removeInstallRecord() {
	try { fs.rmSync(INSTALL_RECORD(), { force: true }); } catch { }
}

function writeInstallRecord(targetVersion) {
	try {
		fs.writeFileSync(INSTALL_RECORD(), JSON.stringify({ fromVersion: app.getVersion(), targetVersion }));
	} catch (err) {
		log(`could not record the update install: ${err?.message ?? err}`);
	}
}

function shouldReportDownloadProgress(state, percent) {
	return state.status !== "downloading" || updateMachine.shouldReportDownloadProgress(state.downloadPercent, percent);
}

function adoptOfferedNotes(info) {
	try {
		const groups = releaseNotes.releaseNoteGroups(info);
		if (groups.length > 0 || offeredGroups[0]?.version !== info?.version) offeredGroups = groups;
	} catch (err) {
		log(`update notes unreadable: ${err?.message ?? err}`);
	}
}

/** Resolves T3's check result (DesktopUpdates.ts:576-626): `checked` false when no check ran
 *  (updates unavailable, or another action of ours is under way), true once one ran, whatever it
 *  found (a failed check shows in the state). The sidebar's "Could not check for updates" toast
 *  reads it. */
function checkForUpdates() {
	if (!autoUpdater) return Promise.resolve({ checked: false });
	// Do not gate on display state: a stale spinner or error must never disable future background
	// checks. Only a check or download of ours still running skips this one, as T3's active action
	// does (DesktopUpdates.ts:583-591); electron-updater owns the rest of its in-flight work.
	// Nor during an install: its feed errors must never read as the install's.
	if (activeAction || installing) return Promise.resolve({ checked: false });
	activeAction = "check";
	activeCheck = autoUpdater
		.checkForUpdates()
		.then((result) => {
			if (!result && !updateMachine.isOffered(updateState)) setUpdateState({ ...updateState, status: "idle" });
		})
		.catch((err) => {
			log(`update check failed: ${err?.message ?? err}`);
			// A download under way stays on screen, its own promise reports how it ends; and an offer
			// stays through a failed check, with its notes (docs/specs/t3-style-updates.md, PR 3).
			if (updateState.status !== "downloading" && updateState.status !== "available") setUpdateState(updateMachine.reduceOnCheckFailure(updateState, CHECK_FAILED, nowIso()));
		})
		.finally(() => { activeAction = null; activeCheck = null; });
	return activeCheck.then(() => ({ checked: true }));
}

/** Download the offered version (the user clicked Download, also to retry a failed download).
 *  A check running now finishes first, then the click is admitted (T3's admitAfterCheck,
 *  DesktopUpdates.ts:526-540, 640-644). Re-checks first, as T3 does (:658-674): electron-updater
 *  downloads what its last check found, which can be hours old. A failed re-check keeps the known
 *  offer, which still downloads; a re-check that finds nothing (the release was pulled) clears
 *  the offer and downloads nothing. Resolves T3's action result (DesktopUpdates.ts:628-768):
 *  `accepted` once admitted, `completed` once downloaded; the sidebar's toasts read it. */
async function downloadUpdateNow({ expect = null } = {}) {
	const refused = { accepted: false, completed: false };
	if (!autoUpdater || installing || updateEverything?.running()) return refused;
	if (activeAction === "check" && activeCheck) await activeCheck.catch(() => {});
	if (activeAction || installing || updateEverything?.running() || !updateMachine.hasDownloadableOffer(updateState)) return refused;
	activeAction = "download";
	const clicked = updateState;
	try {
		let pulled = false;
		const nothingOffered = () => { pulled = true; };
		autoUpdater.on("update-not-available", nothingOffered);
		try {
			await autoUpdater.checkForUpdates();
		} catch (err) {
			log(`download re-check failed: ${err?.message ?? err}; downloading the known offer`);
		} finally {
			autoUpdater.removeListener("update-not-available", nothingOffered);
		}
		if (pulled) {
			log("download re-check: the feed no longer offers it; nothing downloads");
			setUpdateState(updateMachine.reduceOnNoUpdate(updateState, nowIso()));
			return { accepted: true, completed: false };
		}
		if (!updateMachine.hasDownloadableOffer(updateState)) {
			if (updateState.status !== "checking") return { accepted: true, completed: false };
			setUpdateState({ ...clicked });
		}
		if (expect !== null && updateState.availableVersion !== expect) {
			log(`menu download: the feed now offers ${updateState.availableVersion}, not ${expect}; nothing downloads`);
			return { accepted: true, completed: false, superseded: true };
		}
		setUpdateState(updateMachine.reduceOnDownloadStart(updateState));
		try {
			await autoUpdater.downloadUpdate();
		} catch (err) {
			log(`update download failed: ${err?.message ?? err}`);
			setUpdateState(updateMachine.reduceOnDownloadFailure(updateState, DOWNLOAD_FAILED));
			return { accepted: true, completed: false };
		}
		return { accepted: true, completed: updateState.status === "downloaded" };
	} finally {
		activeAction = null;
	}
}

const INSTALL_QUIT_GRACE_MS = 10 * 1000;

function installAccepted() {
	return installing || (!!autoUpdater && updateMachine.hasInstallableDownload(updateState) && !updateEverything?.running());
}

async function installUpdateNow({ fromSidebar = false, expect = null } = {}) {
	if (installing || !installAccepted()) return undefined;
	if (expect !== null && updateState.downloadedVersion !== expect) return { superseded: true };
	installing = true;
	installNotifies = fromSidebar;
	if (updateState.errorContext === "install") setUpdateState({ ...updateState, errorContext: null, message: null });
	const downloaded = updateState.downloadedVersion;
	let offered = null;
	try {
		const result = await autoUpdater.checkForUpdates();
		const version = result?.updateInfo?.version;
		if (typeof version === "string" && typeof downloaded === "string" && releaseNotes.compareVersions(version, downloaded) > 0) offered = result.updateInfo;
	} catch (err) {
		log(`install re-check failed: ${err?.message ?? err}; installing ${downloaded}`);
	}
	if (offered && expect !== null) {
		log(`menu install: the feed now offers ${offered.version}, not the ${expect} its dialog named; nothing installs`);
		installing = false;
		adoptOfferedNotes(offered);
		const notes = offeredNotes();
		setUpdateState(updateMachine.reduceOnUpdateAvailable({ ...updateState, downloadedVersion: null }, offered.version, nowIso(), notes.releaseNotes, notes.omittedReleaseCount));
		return { superseded: true };
	}
	if (offered) {
		log(`install: ${offered.version} is newer than the downloaded ${downloaded}; downloading it first`);
		adoptOfferedNotes(offered);
		const notes = offeredNotes();
		setUpdateState(updateMachine.reduceOnDownloadStart(updateMachine.reduceOnUpdateAvailable({ ...updateState, downloadedVersion: null }, offered.version, nowIso(), notes.releaseNotes, notes.omittedReleaseCount)));
		try {
			await autoUpdater.downloadUpdate();
		} catch (err) {
			// Install nothing; offer the newer one again, with T3's "Download failed for X" retry. From
			// the sidebar it says so too, as T3's installLocalUpdate does with that failed result
			// (apps/web/src/components/sidebar/SidebarUpdatePill.tsx:172-195 at df09ced7).
			log(`install: downloading ${offered.version} failed (${err?.message ?? err}); nothing installed`);
			installing = false;
			setUpdateState(updateMachine.reduceOnDownloadFailure(updateState, DOWNLOAD_FAILED));
			noticeInstallFailure(DOWNLOAD_FAILED);
			return;
		}
	}
	quitAndInstallNow();
}

function quitAndInstallNow() {
	try {
		releaseNotes.mergeNotesCache(DATA_DIR(), offeredGroups);
	} catch (err) {
		log(`could not save the release notes for What's new: ${err?.message ?? err}`);
	}
	const hadServer = !!serverProcess;
	let stopped = Promise.resolve();
	try {
		stopped = killServer();
	} catch {
	}
	serverStoppedForInstall = hadServer ? stopped : null;
	// The next launch compares this with its own version: still the old one means it didn't apply (T3).
	if (updateState.downloadedVersion) writeInstallRecord(updateState.downloadedVersion);
	let quitting = false;
	const markQuitting = () => { quitting = true; };
	app.once("before-quit", markQuitting);
	installWatch = {
		markQuitting,
		timer: setTimeout(() => {
			installWatch = null;
			if (quitting) return;
			app.removeListener("before-quit", markQuitting);
			installing = false;
			log("install did not quit the app; relaunching on the current version");
			app.relaunch();
			app.exit(0);
		}, INSTALL_QUIT_GRACE_MS),
	};
	quitRequested = true;
	// From here an updater error is the install's (T3's install action, which owns its recovery).
	activeAction = "install";
	try {
		// Silent, and run the new version after (T3's quitAndInstall, DesktopUpdates.ts:930-933):
		// NSIS shows no installer window and always relaunches.
		autoUpdater.quitAndInstall(true, true);
	} catch (err) {
		log(`quitAndInstall failed: ${err?.message ?? err}`);
		recoverFailedInstall();
	}
}

let updateEverything = null;
let pushRemoteStatus = null;
const updateActions = createUpdateActions({
	updater: () => autoUpdater,
	state: () => updateState,
	check: () => checkForUpdates(),
	activate: () => activateWindow(),
	appWindow: () => dialogParent(appWindow()),
	downloadStarted: (version) => {
		const notes = offeredNotes();
		const offered = updateState.availableVersion === version && updateState.downloadedVersion === null
			? updateState
			: updateMachine.reduceOnUpdateAvailable({ ...updateState, downloadedVersion: null }, version, nowIso(), notes.releaseNotes, notes.omittedReleaseCount);
		setUpdateState(updateMachine.reduceOnDownloadStart(offered));
	},
	// Its failure offers it again with T3's download retry: nothing stays at 0%.
	downloadFailed: () => setUpdateState(updateMachine.reduceOnDownloadFailure(updateState, DOWNLOAD_FAILED)),
	installing: () => installing,
	startInstall: () => { installing = true; quitAndInstallNow(); },
	adoptNotes: (info) => adoptOfferedNotes(info),
	get appVersion() { return app.getVersion(); },
	compareVersions: releaseNotes.compareVersions,
	show: (options, parent) => {
		const owner = dialogParent(parent);
		return owner ? dialog.showMessageBox(owner, options) : dialog.showMessageBox(options);
	},
	download: (version) => downloadUpdateNow({ expect: version }),
	install: (version) => installUpdateNow({ expect: version }),
	running: () => updateEverything?.running() ?? false,
	restartsApp: () => updateEverything?.restartsApp?.() ?? true,
	pinFeed: (version) => require("./nightly-updater.cjs").pinFeed(autoUpdater, version, { override: process.env.LH_UPDATE_FEED }),
	log,
});

const UPDATE_EVERYTHING_RESULT = () => path.join(app.getPath("userData"), "update-everything.json");

const pageLoads = new WeakMap();
function pageLoadsOf(win) {
	if (!win || win.isDestroyed()) return null;
	let page = pageLoads.get(win);
	if (page) return page;
	let generation = 0;
	let settled = 0;
	let closed = false;
	const watchers = new Set();
	const changed = () => { for (const watcher of [...watchers]) watcher(); };
	win.webContents.on("did-navigate", () => { generation += 1; });
	win.webContents.on("did-finish-load", () => { settled += 1; changed(); });
	win.webContents.on("did-fail-load", (_event, _code, _description, _url, isMainFrame) => { if (isMainFrame) { settled += 1; changed(); } });
	win.once("closed", () => { closed = true; changed(); });
	page = {
		generation: () => generation,
		settled: () => settled,
		closed: () => closed || win.isDestroyed(),
		watch: (watcher) => { watchers.add(watcher); return () => watchers.delete(watcher); },
	};
	pageLoads.set(win, page);
	return page;
}

function updateEverythingDeps(list, inApp) {
	const ask = (options) => {
		const parent = list.current()?.win;
		const settings = { type: "question", noLink: true, defaultId: 0, cancelId: options.buttons.length - 1, ...options };
		return (parent ? dialog.showMessageBox(parent, settings) : dialog.showMessageBox(settings)).then(({ response }) => response);
	};
	return {
		appVersion: app.getVersion(),
		updater: {
			state: () => (autoUpdater ? updateState : { ...updateState, status: "disabled" }),
			check: () => checkForUpdates(),
			download: downloadUpdateNow,
			pin: updateActions.pin,
			downloadPinned: updateActions.downloadPinned,
			downloadExact: updateActions.downloadExact,
			installPinned: updateActions.installPinned,
			install: () => installUpdateNow(),
		},
		selection: () => list.current(),
		request: (origin, pathname, { token, method = "GET", body, timeoutMs } = {}) => requestServer(origin, pathname, {
			token, method, protocol: false, ...(timeoutMs && { timeoutMs }),
			...(body && { body: JSON.stringify(body), headers: { "content-type": "application/json" } }),
		}),
		confirm: ask,
		askInApp: (selection, plan) => inApp.ask(selection?.win, plan),
		tell: ({ message, detail }) => ask({ type: "info", message, detail, buttons: ["OK"] }),
		progress: (origin, text) => list.coverForUpdate(origin, text),
		fail: (origin, problem) => list.endUpdate(origin, problem),
		reconnect: (origin, version) => list.endUpdate(origin, null, { version }),
		page: pageLoadsOf,
		saveResult: (record) => fs.writeFileSync(UPDATE_EVERYTHING_RESULT(), JSON.stringify(record), { mode: 0o600 }),
		takeResult: () => {
			let raw;
			try { raw = fs.readFileSync(UPDATE_EVERYTHING_RESULT(), "utf8"); } catch { return null; }
			try { fs.unlinkSync(UPDATE_EVERYTHING_RESULT()); } catch { }
			return JSON.parse(raw);
		},
		now: () => Date.now(),
		sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
	};
}

function setupAutoUpdater() {
	if (!app.isPackaged) {
		log("auto-update: dev build - updater disabled");
		setUpdateState({ ...updateState, status: "disabled" });
		return;
	}
	readInstallRecord();
	if (notAppliedVersion) setUpdateState({ ...updateState });
	try {
		autoUpdater = require("electron-updater").autoUpdater;
		const feed = process.env.LH_UPDATE_FEED;
		const { lhNightlyRepository } = require("../package.json");
		if (feed) {
			autoUpdater.setFeedURL({ provider: "generic", url: feed });
			log(`auto-update: LH_UPDATE_FEED override -> ${feed}`);
		} else if (lhNightlyRepository) {
			const { NightlyProvider } = require("./nightly-updater.cjs");
			autoUpdater.setFeedURL({ provider: "custom", updateProvider: NightlyProvider, repository: lhNightlyRepository });
		}
	} catch (err) {
		autoUpdater = null;
		log(`auto-update: electron-updater unavailable (${err?.message ?? err}) - updates disabled`);
		setUpdateState({ ...updateState, status: "disabled" });
		return;
	}
	autoUpdater.autoDownload = false;
	autoUpdater.autoInstallOnAppQuit = false;
	autoUpdater.fullChangelog = true;
	autoUpdater.logger = {
		info: (m) => log(`updater: ${m}`),
		warn: (m) => log(`updater warn: ${m}`),
		debug: (m) => {},
		error: (m) => log(`updater error: ${m}`),
	};
	// An offered, downloading or downloaded update stays on screen while a later check runs
	// (T3: "An offer stays on screen while re-checking", DesktopUpdates.ts:594-597), and so does a
	// failed download being retried from "error" (its Download re-checks first).
	const offering = () => updateMachine.isOffered(updateState) || updateState.status === "downloading" || updateMachine.hasDownloadableOffer(updateState);
	autoUpdater.on("checking-for-update", () => { if (!offering()) setUpdateState(updateMachine.reduceOnCheckStart(updateState, nowIso())); });
	autoUpdater.on("update-available", (info) => {
		if (updateState.status === "downloaded" || updateState.status === "downloading" || typeof info?.version !== "string") return;
		// Found again: nothing changes (T3's handleUpdateAvailable, DesktopUpdates.ts:1080).
		if (updateMachine.isOffered(updateState) && updateState.availableVersion === info.version) return;
		adoptOfferedNotes(info);
		const notes = offeredNotes();
		setUpdateState(updateMachine.reduceOnUpdateAvailable(updateState, info.version, nowIso(), notes.releaseNotes, notes.omittedReleaseCount));
	});
	autoUpdater.on("download-progress", (progress) => {
		const percent = Number.isFinite(progress?.percent) ? Math.min(100, Math.max(0, progress.percent)) : null;
		if (shouldReportDownloadProgress(updateState, percent)) setUpdateState(updateMachine.reduceOnDownloadProgress(updateState, percent));
	});
	autoUpdater.on("update-not-available", () => { if (!offering()) setUpdateState(updateMachine.reduceOnNoUpdate(updateState, nowIso())); });
	autoUpdater.on("update-downloaded", (info) => {
		log(`update downloaded: ${info?.version} - pill shown`);
		if (typeof info?.version === "string") setUpdateState(updateMachine.reduceOnDownloadComplete(updateState, info.version));
	});
	autoUpdater.on("error", (err) => {
		log(`updater error: ${err?.message ?? err}`);
		// An install's error (electron-updater reports a failed installer here): T3's recovery, with no
		// generic error on top. A check or download of ours reports through its own promise, and a
		// later error must not hide an update already staged (as T3's check failure keeps it).
		if (activeAction === "install") { recoverFailedInstall(); return; }
		if (installing) return;
		if (activeAction || updateState.downloadedVersion) return;
		setUpdateState(updateMachine.reduceOnUpdaterError(updateState, UPDATE_FAILED, nowIso()));
	});
}

function appWindow() {
	if (serverList) return serverList.appWindow();
	return [...trustedAppWindows].find((win) => !win.isDestroyed()) ?? null;
}

function dialogParent(win) {
	return win && !win.isDestroyed() && win.isVisible() ? win : null;
}

/** The menu's check shows its dialog over the app's window: restore and focus it, or start
 *  reopening it when it is gone, without waiting for a reconnect (T3's desktopWindow.activate,
 *  DesktopWindow.ts:1169-1189 at df09ced7, reveals its splash and returns). The window to
 *  parent the dialog on, or null while one is still opening. */
function activateWindow() {
	let win = appWindow();
	if (!win) {
		try {
			const opening = reopenWindow?.();
			if (opening && typeof opening.then === "function") opening.catch((err) => log(`menu reopen failed: ${err?.message ?? err}`));
		} catch (err) {
			log(`menu reopen failed: ${err?.message ?? err}`);
		}
		win = appWindow();
		if (!win) return null;
	}
	if (win.isMinimized()) win.restore();
	win.focus();
	return dialogParent(win);
}

function zoomStep(win, dir) {
	const current = win.webContents.getZoomFactor();
	const next =
		dir > 0
			? ZOOM_LADDER.find((f) => f > current + 0.001) ?? ZOOM_LADDER[ZOOM_LADDER.length - 1]
			: [...ZOOM_LADDER].reverse().find((f) => f < current - 0.001) ?? ZOOM_LADDER[0];
	applyZoom(win, next);
}

function applyZoom(win, factor) {
	factor = Math.min(2, Math.max(0.75, factor));
	win.webContents.setZoomFactor(factor);
	if (trustedAppWindows.has(win)) win.webContents.send("lh:zoom", factor);
}

function installMenu() {
	const template = [
		{
			label: app.name,
			submenu: [
				{ role: "about" },
				// T3's native dialogs, in the local window and onto a server (revision PR 6). In every
				// platform's menu, unlike T3 (macOS only, DesktopApplicationMenu.ts:217-225 at df09ced7):
				// it is the way out when this app is too old to open its server, when there is no server
				// page, so no sidebar control or Settings (owner, 2026-11-18 and 2026-11-21).
				{ label: "Check for Updates…", click: () => { void updateActions.checkNatively(); } },
				...(serverList ? [{ label: "Switch server…", click: () => serverList.show({ check: true }) }] : []),
				{ type: "separator" },
				{ role: "hide" },
				{ role: "hideOthers" },
				{ type: "separator" },
				{ role: "quit" },
			],
		},
		{ label: "Edit", submenu: [{ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }] },
		{
			label: "View",
			submenu: [
				{ role: "reload" },
				{ role: "toggleDevTools" },
				{ type: "separator" },
				{
					label: "Actual Size",
					accelerator: "CommandOrControl+0",
					click: () => { const win = BrowserWindow.getFocusedWindow(); if (win) applyZoom(win, 1); },
				},
				{
					label: "Zoom In",
					accelerator: "CommandOrControl+Plus",
					click: () => { const win = BrowserWindow.getFocusedWindow(); if (win) zoomStep(win, +1); },
				},
				{
					label: "Zoom Out",
					accelerator: "CommandOrControl+-",
					click: () => { const win = BrowserWindow.getFocusedWindow(); if (win) zoomStep(win, -1); },
				},
				{ type: "separator" },
				{ role: "togglefullscreen" },
			],
		},
		{ role: "windowMenu" },
	];
	Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function startLocalServer(signal) {
	if (serverProcess?.connected && localOrigin) {
		chatgpt?.resume();
		subscriptions?.resume();
		return localOrigin;
	}
	const url = `http://127.0.0.1:${await freePort()}`;
	signal.throwIfAborted();
	desktopAPISecret = randomBytes(32).toString("hex");
	const ownedOrigin = new URL(url).origin;
	chatgpt = createChatGPT({
		store: fileStore(path.join(app.getPath("userData"), "chatgpt-credentials.json")),
		openExternal: (target) => shell.openExternal(target),
		onChange: (value) => {
			chatgptChild?.send(value);
			for (const win of trustedAppWindows) win.webContents.send("lh:chatgpt:changed");
		},
	});
	subscriptions = createSubscriptions({
		directory: app.getPath("userData"),
		loadSDK: () => loadSubscriptionSDK(path.dirname(serverEntry())),
		openExternal: (target) => shell.openExternal(target),
		onChange: (snapshot) => {
			subscriptionChild?.send(snapshot);
			for (const win of trustedAppWindows) win.webContents.send("lh:subscriptions:changed");
		},
	});
	await subscriptions.ready;
	signal.throwIfAborted();
	log(`starting server: ${serverEntry()}`);
	log(`data dir: ${DATA_DIR()}${fs.existsSync(AUTH_FILE()) ? " · auth.json: present" : " · auth.json: ABSENT (no BYOK keys yet)"}`);
	const child = await startServer(new URL(url).port);
	await waitUntilUp(url, child);
	log(`server up: ${url}`);
	const token = await exchangeDesktopSession(ownedOrigin, desktopAPISecret);
	if (serverProcess !== child || !child.connected) throw new Error("Bundled server stopped before login completed.");
	desktopSessionToken = token;
	localOrigin = ownedOrigin;
	lastLocalOrigin = ownedOrigin;
	log("desktop session ready");
	return url;
}

async function main() {
	app.on("window-all-closed", () => {
		chatgpt?.pause();
		subscriptions?.pause();
		if (process.platform !== "darwin") app.quit();
	});

	app.on("before-quit", () => { serverList?.close(); void killServer(); });
	process.on("exit", killServer);
	process.on("SIGHUP", killServer);

	await app.whenReady();

	appearance = readAppearance(serverDataDir({
		devUrl: process.env.LH_DEV_URL, env: process.env,
		packagedDataDir: DATA_DIR(), repoRoot: path.join(__dirname, ".."),
	}));
	nativeTheme.themeSource = themeSourceFor(appearance.mode);

	const devUrl = process.env.LH_DEV_URL;
	if (devUrl) {
		log(`dev mode: ${devUrl} — waiting for server`);
		const { waitForDevServer } = require("./dev-server-readiness.cjs");
		const startup = new AbortController();
		const cancelStartup = () => startup.abort(new Error("Development startup cancelled by application quit"));
		app.once("before-quit", cancelStartup);
		try {
			await waitForDevServer(devUrl, { signal: startup.signal });
			if (startup.signal.aborted) return;
			log(`dev server ready: ${devUrl}`);
		} catch (error) {
			if (!startup.signal.aborted) {
				log(`dev server startup failed: ${error?.message ?? error}`);
				app.exit(1);
			}
			return;
		} finally {
			app.removeListener("before-quit", cancelStartup);
		}
		localOrigin = new URL(devUrl).origin;
	}

	ipcMain.handle("lh:chatgpt:control", async (event, command) => {
		if (!trustedAppWindows.has(BrowserWindow.fromWebContents(event.sender)) || !trustedSender(event, localOrigin, BrowserWindow)) return { error: "Untrusted desktop request." };
		if (!chatgpt || !serverProcess?.connected) return { available: false, pending: false, activeId: null, accounts: [], error: "ChatGPT sign-in requires the desktop app's private server connection. Browser-only and externally launched development servers keep API-key connections." };
		return chatGPTControl(command, chatgpt);
	});

	ipcMain.handle("lh:subscriptions:control", async (event, command) => {
		if (!trustedAppWindows.has(BrowserWindow.fromWebContents(event.sender)) || !trustedSender(event, localOrigin, BrowserWindow)) throw new Error("Untrusted desktop request.");
		if (!subscriptions || !serverProcess?.connected) {
			if (command?.op === "status") return [];
			throw new Error("Subscription sign-in requires the desktop app's private server connection.");
		}
		return subscriptionControl(command, subscriptions);
	});

	ipcMain.handle("lh:subscriptions:web-browser", async (event, action) => {
		if (!devUrl || !trustedAppWindows.has(BrowserWindow.fromWebContents(event.sender)) || !trustedSender(event, localOrigin, BrowserWindow)) throw new Error("Untrusted development request.");
		await openWebSubscriptionBrowser(action, localOrigin, { openExternal: (target) => shell.openExternal(target) });
	});

	ipcMain.handle("lh:attachment:pick", (event, mode) => pickAttachmentPath(event, mode, {
		BrowserWindow, dialog, trustedAppWindows, origin: localOrigin,
	}));

	setupAutoUpdater();
	ipcMain.handle("lh:update-install", (event, source) => {
		if (!trustedAppWindows.has(BrowserWindow.fromWebContents(event.sender)) || !trustedSender(event, localOrigin, BrowserWindow)) throw new Error("Untrusted desktop request.");
		const accepted = installAccepted();
		void installUpdateNow({ fromSidebar: source === "sidebar" });
		return accepted;
	});
	ipcMain.handle("lh:update:download", (event) => {
		if (!trustedAppWindows.has(BrowserWindow.fromWebContents(event.sender)) || !trustedSender(event, localOrigin, BrowserWindow)) throw new Error("Untrusted desktop request.");
		// Re-checks, then downloads; resolves T3's { accepted, completed } with the state for the toasts.
		return downloadUpdateNow().then((result) => ({ ...result, state: updateState }));
	});
	ipcMain.handle("lh:update:get", (event) => {
		if (!trustedAppWindows.has(BrowserWindow.fromWebContents(event.sender)) || !trustedSender(event, localOrigin, BrowserWindow)) throw new Error("Untrusted desktop request.");
		return updateState;
	});
	const noticeSender = (event) => trustedAppWindows.has(BrowserWindow.fromWebContents(event.sender)) && trustedSender(event, localOrigin ?? lastLocalOrigin, BrowserWindow);
	ipcMain.handle("lh:update:claim-notice", (event, key) => {
		if (!noticeSender(event)) throw new Error("Untrusted desktop request.");
		return claimUpdateNotice(key, event.sender);
	});
	ipcMain.handle("lh:update:ack-notice", (event, key) => {
		if (!noticeSender(event)) throw new Error("Untrusted desktop request.");
		return ackUpdateNotice(key, event.sender);
	});
	ipcMain.handle("lh:update:check", (event) => {
		if (!trustedAppWindows.has(BrowserWindow.fromWebContents(event.sender)) || !trustedSender(event, localOrigin, BrowserWindow)) throw new Error("Untrusted desktop request.");
		// T3's { checked } with the state, once the check ends: the sidebar's toast reads it.
		return checkForUpdates().then((result) => ({ ...result, state: updateState }));
	});

	ipcMain.handle("lh:zoom:get", (event) => {
		if (!trustedAppWindows.has(BrowserWindow.fromWebContents(event.sender)) || !trustedSender(event, localOrigin, BrowserWindow)) throw new Error("Untrusted desktop request.");
		return event.sender.getZoomFactor();
	});
	ipcMain.on("lh:expand-window", (event) => {
		const win = BrowserWindow.fromWebContents(event.sender);
		if (!trustedAppWindows.has(win) || !trustedSender(event, localOrigin, BrowserWindow)) return;
		const { x, y, width, height } = win.getBounds();
		const target = SIDEBAR_AUTOCLOSE;
		if (width < target) win.setBounds({ x, y, width: target, height });
	});
	ipcMain.on("lh:appearance", (event, next) => {
		if (!trustedAppWindows.has(BrowserWindow.fromWebContents(event.sender)) || !trustedSender(event, localOrigin, BrowserWindow)) return;
		appearance = normalizeAppearance(next);
		nativeTheme.themeSource = themeSourceFor(appearance.mode);
		for (const win of trustedAppWindows) applyChrome(win);
	});
	if (devUrl) {
		installMenu();
		reopenWindow = () => createWindow(devUrl).win;
		reopenWindow();
	} else {
		session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ["<all_urls>"] }, (details, callback) => {
			callback({ requestHeaders: desktopAPIHeaders(details, localOrigin, desktopSessionToken, [...trustedAppWindows]) });
		});
		serverList = await createServerList({
			app, BrowserWindow, WebContentsView, ipcMain, session, shell, safeStorage, dialog,
			startLocal: startLocalServer, stopLocal: killServer, createLocalWindow: () => createWindow(),
			setLocalMenu: () => installMenu(), themeMode: () => appearance.mode,
			updatingServer: () => updateEverything?.server() ?? null,
			selected: () => pushRemoteStatus?.(),
		});
		installMenu();
		reopenWindow = () => serverList.reopen();
		const inApp = createUpdateEverythingDialog({ ipcMain, WebContentsView, session, themeMode: () => appearance.mode });
		updateEverything = createUpdateEverything(updateEverythingDeps(serverList, inApp));
		const pageGeneration = (win) => pageLoadsOf(win)?.generation() ?? 0;
		registerDesktopUpdateIPC(ipcMain, { current: () => serverList.current(), updateEverything, pageGeneration });
		pushRemoteStatus = createStatusPush({ current: () => serverList.current(), updateEverything, pageGeneration });
		registerChatGPTSignInIPC(ipcMain, {
			current: () => serverList.current(), signIn: (accountId) => serverList.chatgptSignIn(accountId), cancel: () => serverList.chatgptCancel(),
		});
		const relaunch = updateEverything.takeLaunch();
		await serverList.launch({ server: relaunch?.server });
		void updateEverything.afterLaunch(relaunch);
	}
	app.on("activate", () => {
		if (BrowserWindow.getAllWindows().length === 0) reopenWindow();
	});
	if (autoUpdater) {
		setTimeout(() => checkForUpdates(), UPDATE_STARTUP_DELAY_MS);
		setInterval(() => checkForUpdates(), UPDATE_CHECK_INTERVAL_MS);
	}
}