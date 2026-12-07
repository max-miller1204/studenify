// Ported from T3 Code (github.com/pingdotgg/t3code) at df09ced7. MIT License, Copyright (c) 2026 T3 Tools Inc. See THIRD_PARTY_NOTICES.md.
"use strict";

function createUpdateActions(deps) {
	const wait = deps.wait ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));

	async function pin() {
		const updater = deps.updater();
		if (!updater) return null;
		const result = await updater.checkForUpdates();
		const info = result?.updateInfo;
		if (typeof info?.version !== "string" || deps.compareVersions(info.version, deps.appVersion) <= 0) return null;
		deps.adoptNotes(info);
		return info.version;
	}

	async function downloadPinned(target) {
		const updater = deps.updater();
		if (!updater || deps.installing()) throw new Error("The updater is busy or unavailable.");
		const ready = () => deps.state().status === "downloaded" && deps.state().version === target;
		for (let attempt = 0; attempt < 2 && !ready(); attempt++) {
			let listener;
			const downloaded = new Promise((resolve) => { listener = resolve; updater.once("update-downloaded", listener); });
			try {
				deps.downloadStarted?.(target);
				await updater.downloadUpdate();
				await Promise.race([downloaded, wait(1000)]);
			} catch (error) {
				deps.downloadFailed?.(target);
				throw error;
			} finally {
				updater.removeListener("update-downloaded", listener);
			}
		}
		if (!ready()) throw new Error(`Downloaded ${deps.state().version}, not the pinned ${target}.`);
	}

	async function downloadExact(target) {
		const updater = deps.updater();
		if (!updater) throw new Error("The updater is unavailable.");
		deps.pinFeed(target);
		try {
			let result = await updater.checkForUpdates();
			if (result?.updateInfo?.version !== target) result = await updater.checkForUpdates();
			const offered = result?.updateInfo?.version;
			if (offered !== target) throw new Error(`The feed offered ${offered ?? "nothing"}, not ${target}.`);
			deps.adoptNotes(result.updateInfo);
			await downloadPinned(target);
		} finally {
			deps.pinFeed(null);
		}
	}

	function installPinned(target) {
		const state = deps.state();
		if (!deps.updater() || deps.installing() || state.status !== "downloaded" || state.version !== target) throw new Error(`Version ${target} isn't ready to install.`);
		deps.startInstall();
	}

	async function checkNatively() {
		const show = deps.show;
		if (deps.installing()) return;
		if (deps.running()) {
			const detail = deps.restartsApp?.() === false ? "Only the server is updating. LearnHarness stays open." : "LearnHarness restarts by itself when the server is back.";
			await show({ type: "info", title: "Update in progress", message: "Update everything is running.", detail, buttons: ["OK"] }, deps.appWindow?.() ?? null);
			return;
		}
		if (!deps.updater()) {
			await show({ type: "info", title: "Updates unavailable", message: "Automatic updates are not available right now.", detail: "Automatic updates are not available in this build.", buttons: ["OK"] }, deps.appWindow?.() ?? null);
			return;
		}
		let parent = null;
		try { parent = (await deps.activate()) ?? null; } catch { }
		const { checked } = await deps.check();
		if (deps.installing()) return;
		const state = deps.state();
		if (!checked && state.status !== "downloading") return;
		await dialogFor(state, parent, true);
	}

	async function dialogFor(state, parent, followUp) {
		const show = deps.show;
		const parentNow = () => (deps.appWindow ? deps.appWindow() : parent);
		const offered = state.availableVersion ?? state.version ?? null;
		const unchanged = (version) => {
			const now = deps.state();
			return !deps.running() && now.status === state.status && (now.downloadedVersion ?? now.availableVersion ?? now.version ?? null) === version;
		};
		const superseded = async (result) => {
			if (followUp && result?.superseded) await dialogFor(deps.state(), parent, false);
		};
		if (state.status === "up-to-date") {
			await show({ type: "info", title: "You're up to date!", message: `LearnHarness ${deps.appVersion} is currently the newest version available.`, buttons: ["OK"] }, parentNow());
		} else if (state.status === "available") {
			const { response } = await show({
				type: "info", title: "Update available",
				message: offered ? `LearnHarness ${offered} is available.` : "A new version of LearnHarness is available.",
				detail: `You're running LearnHarness ${deps.appVersion}.`, buttons: ["Download", "Later"], defaultId: 0, cancelId: 1,
			}, parentNow());
			if (response === 0 && offered && unchanged(offered)) await superseded(await deps.download(offered));
		} else if (state.status === "downloading") {
			await show({ type: "info", title: "Update downloading", message: offered ? `LearnHarness ${offered} is already downloading.` : "A new version of LearnHarness is already downloading.", buttons: ["OK"] }, parentNow());
		} else if (state.status === "downloaded") {
			const version = state.downloadedVersion ?? offered;
			const { response } = await show({
				type: "info", title: "Update ready",
				message: version ? `LearnHarness ${version} is ready to install.` : "A new version of LearnHarness is ready to install.",
				detail: "LearnHarness will restart to install it. Any running tasks will be interrupted.", buttons: ["Restart", "Later"], defaultId: 0, cancelId: 1,
			}, parentNow());
			if (response === 0 && version && unchanged(version)) await superseded(await deps.install(version));
		} else if (state.status === "error") {
			await show({ type: "warning", title: "Update check failed", message: "Could not check for updates.", detail: state.message ?? "An unknown error occurred. Please try again later.", buttons: ["OK"] }, parentNow());
		}
	}

	return { pin, downloadPinned, downloadExact, installPinned, checkNatively };
}

module.exports = { createUpdateActions };
