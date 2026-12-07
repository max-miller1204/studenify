"use strict";

const { fromRemoteWindow } = require("./update-everything-ipc.cjs");

const CHANNEL = "lh:chatgpt-sign-in";
const ACCOUNT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function valid(action, args) {
	if (action === "cancel") return args.length === 0;
	if (action !== "start" || args.length > 1) return false;
	return args[0] === undefined || (typeof args[0] === "string" && ACCOUNT_ID.test(args[0]));
}

function registerChatGPTSignInIPC(ipcMain, { current, signIn, cancel }) {
	ipcMain.handle(CHANNEL, async (event, action, ...args) => {
		if (!fromRemoteWindow(event, current) || !valid(action, args)) throw new Error("Untrusted desktop request.");
		return action === "cancel" ? cancel() : signIn(args[0]);
	});
}

module.exports = { registerChatGPTSignInIPC, CHANNEL };
