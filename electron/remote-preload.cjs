const { contextBridge, ipcRenderer } = require("electron");

const CHANNEL = "lh:desktop-update";
const STATUS_CHANNEL = "lh:desktop-update-status";
const SIGN_IN = "lh:chatgpt-sign-in";

const asked = (action) => (globalThis.navigator?.userActivation?.isActive === true
	? ipcRenderer.invoke(CHANNEL, action)
	: Promise.reject(new Error("Update everything opens only from a click.")));

if (location.protocol === "https:") {
	contextBridge.exposeInMainWorld("lh", Object.freeze({
		desktopUpdate: Object.freeze({
			getStatus: () => ipcRenderer.invoke(CHANNEL, "status"),
			// Main pushes the status whenever this app's updater changes (T3's onUpdateState).
			// The callback gets the status object; nothing else of the event reaches the page.
			onStatus: (callback) => {
				if (typeof callback !== "function") return () => {};
				const listener = (_event, status) => { if (typeof status === "object" && status !== null) callback(status); };
				ipcRenderer.on(STATUS_CHANNEL, listener);
				return () => ipcRenderer.removeListener(STATUS_CHANNEL, listener);
			},
			check: () => ipcRenderer.invoke(CHANNEL, "check"),
			download: () => ipcRenderer.invoke(CHANNEL, "download"),
			install: () => asked("install"),
			installApp: () => ipcRenderer.invoke(CHANNEL, "install-app"),
			everything: () => asked("everything"),
			ready: () => ipcRenderer.invoke(CHANNEL, "ready"),
			later: () => ipcRenderer.invoke(CHANNEL, "later"),
			retry: () => asked("retry"),
			dismiss: () => ipcRenderer.invoke(CHANNEL, "dismiss"),
			takeResult: () => ipcRenderer.invoke(CHANNEL, "take-result"),
		}),
		chatgptSignIn: Object.freeze({
			start: (accountId) => (accountId === undefined ? ipcRenderer.invoke(SIGN_IN, "start") : ipcRenderer.invoke(SIGN_IN, "start", accountId)),
			cancel: () => ipcRenderer.invoke(SIGN_IN, "cancel"),
		}),
	}));
}
