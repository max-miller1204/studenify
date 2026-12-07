"use strict";

/*
 * Update everything (roadmap item 23 PR 2, docs/specs/desktop-server-list.md):
 * from the desktop app's window onto a self-hosted server, bring that server
 * to the exact release this app installs, wait until its launcher has kept
 * it, then install and restart this app. Main owns every step. The remote
 * page only reaches the zero-argument methods in remote-preload.cjs: it can
 * ask main to show its Update everything dialog, never start a run itself.
 *
 * Follows T3 Code at 8cf97b5 where it applies (useUpdateEverything.ts and
 * updateEverythingRun.tsx): one pinned target, servers before this app, a
 * 32-minute "Not back" limit (updateEverythingRun.tsx:191), a 5 s restart
 * countdown that Later postpones (useUpdateEverything.ts:37, :248-249), and a
 * saved result read once on the next launch (updateEverythingRun.tsx:188-189,
 * :251-265). Unlike T3, this app restarts only after the launcher COMMITS the
 * server's new version, not when its restart starts (owner decision).
 */

const { compareVersions, isExactVersion, isNewerVersion, sameReleaseTrack: sameTrack, bridgeNotes } = require("./release-notes.cjs");
const { hasDownloadableOffer, hasInstallableDownload } = require("./update-machine.cjs");

const behindTarget = (running, target) => sameTrack(running, target) && compareVersions(running, target) < 0;

const HANDOFF_TIMEOUT_MS = 32 * 60 * 1000;
const RESTART_DELAY_MS = 5_000;
const POLL_MS = 2_000;
const ROUTE_ERROR_LIMIT = 3;
const SAVED_RESULT_MAX_AGE_MS = 10 * 60 * 1000;
const INSTALL_VERSION_PATH = "/api/updates/install-version";
const PAGE_READY_TIMEOUT_MS = 10_000;
const ASK_COOLDOWN_MS = 3_000;
const TOO_SOON = { title: "Update everything", detail: "Try again in a moment." };
const BUSY = { title: "Update everything", detail: "Update everything is already running." };
const NO_SERVER = { title: "Update everything", detail: "Open a paired server to update it." };
const NOTHING_TO_RETRY = { title: "Update everything", detail: "There is nothing to retry." };

const { hostLabel: serverLabel } = require("./skeleton.cjs");

function plural(count, one, other) {
	return `${count} ${count === 1 ? one : other}`;
}

function confirmation({ label, target, serverBehind, running }) {
	if (!serverBehind) {
		return {
			message: `Restart LearnHarness to update to ${target}?`,
			detail: `${label} already runs ${target}. Only this app restarts.`,
			buttons: ["Restart", "Cancel"], defaultId: 1, cancelId: 1,
		};
	}
	const stops = running > 0 ? ` ${plural(running, "running task", "running tasks")} there will stop.` : "";
	return {
		message: "Update everything?",
		detail: `Update ${label} and this app to ${target}.\n\n1. ${label} updates first and restarts. This takes a few minutes.${stops}\n2. Once ${label} is back, this app restarts to finish.`,
		buttons: ["Update everything", "Cancel"], defaultId: 1, cancelId: 1,
	};
}

/** Settings' This app Install: T3's install confirm (getDesktopUpdateInstallConfirmationMessage,
 *  apps/web/src/components/desktopUpdate.logic.ts:180-197 at df09ced7), worded as
 *  components/install-update-dialog.tsx words it, in a native dialog. */
function installAppConfirmation(version) {
	return {
		message: `Install update${version ? ` ${version}` : ""} and restart LearnHarness?`,
		detail: "Any running tasks will be interrupted. Make sure you're ready before continuing.",
		buttons: ["Install and restart", "Cancel"], defaultId: 1, cancelId: 1,
	};
}

class RunProblem extends Error {
	constructor(message, { server = false, kind = "retry", unreachable = false, version = null } = {}) {
		super(message);
		this.server = server;
		this.kind = kind;
		this.unreachable = unreachable;
		this.version = version;
	}
}

async function readJSON(response) {
	try { return await response.json(); } catch { return null; }
}

function createUpdateEverything(deps) {
	let run = null;
	let asking = false;
	let askingServerOnly = false;
	let holding = null;
	const hold = (origin) => {
		const mine = { origin };
		holding = mine;
		return () => { if (holding === mine) holding = null; };
	};
	let kept = null;
	let result = null;
	let results = 0;
	let decideRestart = null;
	const waits = new Set();
	let declinedAt = -Infinity;
	const clock = () => (deps.now ? deps.now() : Date.now());
	const tooSoon = () => clock() - declinedAt < ASK_COOLDOWN_MS;

	function runView(source) {
		if (!source) return null;
		return {
			phase: source.phase,
			localVersion: source.localVersion,
			restartAt: source.restartAt,
			machines: source.machines.map(({ label, status, startedAt, failure }) => ({ label, status, startedAt, failure })),
			awaitingPage: source.awaitingPage === true,
			keyboard: source.keyboard === true,
		};
	}

	async function reconnect(selection, version) {
		const page = deps.page?.(selection.win) ?? null;
		const before = page && { generation: page.generation(), settled: page.settled() };
		const reloaded = (await deps.reconnect(selection.origin, version)) === true;
		return before && reloaded ? { generation: before.generation + 1, settled: before.settled + 1 } : null;
	}

	function pageShows(source, selection, after = null) {
		const page = deps.page?.(selection.win) ?? null;
		const wait = { source, win: selection.win, generation: after?.generation ?? page?.generation() ?? 0, settle: null };
		source.awaitingPage = true;
		return new Promise((resolve) => {
			let signal = null;
			let unwatch = () => {};
			const late = () => wait.settle(false);
			wait.settle = (shown) => {
				if (!waits.delete(wait)) return;
				if (![...waits].some((other) => other.source === source)) source.awaitingPage = false;
				signal?.removeEventListener("abort", late);
				unwatch();
				resolve(shown);
			};
			waits.add(wait);
			const check = () => {
				if (page?.closed()) return wait.settle(false);
				if (signal || (after && page && page.settled() < after.settled)) return;
				signal = (deps.timeoutSignal ?? AbortSignal.timeout)(PAGE_READY_TIMEOUT_MS);
				if (signal.aborted) return wait.settle(false);
				signal.addEventListener("abort", late, { once: true });
			};
			if (page) unwatch = page.watch(check);
			check();
		});
	}

	const stillOn = (selection) => {
		const now = deps.selection();
		return !!now && now.win === selection.win && now.origin === selection.origin;
	};

	function resultFor(from) {
		if (!result) return null;
		const page = result.page;
		if (page && from && from.win === page.win && !(from.generation >= page.generation)) return null;
		return result;
	}

	const canPlanServerOnly = (state) => state?.status !== "disabled" && isExactVersion(deps.appVersion);

	function status(from) {
		const state = deps.updater.state();
		const downloadPercent = state.status === "downloading" && typeof state.downloadPercent === "number" ? state.downloadPercent : null;
		// A run shows no notes, also in its download step, which the page can't tell from a
		// plain download (T3's `!isRunningEverything`, SidebarUpdatePill.tsx:279-280).
		// A run kept after its failure shows only on its own server's page, where Retry acts.
		const shownKept = kept && deps.selection()?.origin === kept.origin ? kept : null;
		const page = { run: runView(run?.inPage ? run : shownKept), result: resultFor(from)?.id ?? null, serverOnly: canPlanServerOnly(state), ...(Number.isInteger(state.revision) ? { revision: state.revision } : {}) };
		if (run) return { version: deps.appVersion, target: run.target, phase: run.step === "downloading" ? "downloading" : "updating", error: null, downloadPercent, releaseNotes: [], omittedReleaseCount: 0, ...page };
		// The offered version's notes (the reducers keep them until a new check or "no update"
		// clears them, electron/update-machine.cjs), bounded: the sidebar's hover shows them for this
		// app's states, as T3's does.
		const notes = bridgeNotes(state.releaseNotes, state.omittedReleaseCount);
		return {
			version: deps.appVersion,
			target: typeof state.version === "string" ? state.version : null,
			phase: state.status,
			error: state.status === "error" ? "Couldn’t check for updates. Try again later." : null,
			downloadPercent,
			...notes,
			...page,
		};
	}

	async function serverUpdates(origin, token, { restarting = false } = {}) {
		const response = await deps.request(origin, "/api/updates", { token });
		if (response.status === 401) throw new RunProblem("This desktop is no longer paired with the server.", { server: true, kind: "pair" });
		const body = response.ok ? await readJSON(response) : null;
		if (body && typeof body.runningVersion === "string") return body;
		if (restarting) return null;
		throw new RunProblem("Couldn’t read the server’s version. Try again.", { server: true });
	}

	async function runningCount(origin, token) {
		try {
			const response = await deps.request(origin, "/api/updates/running", { token });
			const body = response.ok ? await readJSON(response) : null;
			return Array.isArray(body?.items) ? body.items.length : 0;
		} catch { return 0; }
	}

	async function updateServer(selection, label, target, before, machine = null, beforeVersion = null) {
		const { origin, token } = selection;
		run.step = "updating";
		const coverText = `Updating ${label} to ${target}… This can take a few minutes.`;
		if (!machine) deps.progress(origin, coverText);
		let asked = false;
		const restarting = (restarted = false) => {
			if (!machine || !(asked || restarted) || machine.status === "restarting") return;
			machine.status = "restarting";
			if (!machine.covered) { machine.covered = true; deps.progress(origin, coverText); }
		};
		let attempt = null;
		let routeError = null;
		let routeErrors = 0;
		const ask = async () => {
			let response;
			try {
				response = await deps.request(origin, INSTALL_VERSION_PATH, { token, method: "POST", body: { version: target } });
			} catch {
				return;
			}
			if (response.status >= 500) { routeError = response.status; return; }
			routeError = null;
			const body = await readJSON(response);
			if (response.status === 404) throw new RunProblem(`${label} runs a LearnHarness without Update everything. Update it from its own Settings first.`, { server: true, version: beforeVersion });
			if (response.status === 401) throw new RunProblem("This desktop is no longer paired with the server.", { server: true, kind: "pair" });
			if (!response.ok) throw new RunProblem(`${label} can’t update: ${typeof body?.error === "string" ? body.error : `HTTP ${response.status}`} Nothing was changed.`, { server: true, version: beforeVersion });
			asked = true;
			if (machine?.status === "waiting") machine.status = "downloading";
			const pinned = body?.pinned;
			if (pinned?.version === target && pinned.error === null && typeof pinned.id === "string") attempt = pinned.id;
		};
		const deadline = deps.now() + HANDOFF_TIMEOUT_MS;
		while (deps.now() < deadline) {
			if (!asked) await ask();
			try {
				const health = await deps.request(origin, "/api/health", {});
				const healthy = health.ok && (await readJSON(health))?.version === target;
				const state = await serverUpdates(origin, token, { restarting: true });
				if (!state) { restarting(); throw new Error("not back yet"); }
				if (healthy && state.runningVersion === target && state.committed === true) return;
				if (state.instance !== before) restarting(typeof before === "string");
				if (attempt && state.pinned?.id === attempt && typeof state.pinned.error === "string") {
					throw new RunProblem(`${label} couldn’t start the update: ${state.pinned.error} Your app wasn’t changed.`, { server: true, version: state.runningVersion });
				}
				const started = state.pinned?.version === target && !state.pinned.error;
				if (routeError && state.instance === before && !started) {
					routeErrors += 1;
					if (routeErrors >= ROUTE_ERROR_LIMIT) throw new RunProblem(`${label} can’t update: HTTP ${routeError}. Nothing was changed.`, { server: true, version: state.runningVersion });
				} else {
					routeErrors = 0;
				}
				if (state.instance !== before && state.runningVersion !== target && state.notice?.kind === "rolled-back" && state.notice.version === target) {
					throw new RunProblem(`${label} couldn’t start ${target} and went back to ${state.runningVersion}. Your app wasn’t changed.`, { server: true, version: state.runningVersion });
				}
			} catch (error) {
				if (error instanceof RunProblem) throw error;
				if (asked) restarting();
			}
			await deps.sleep(POLL_MS);
		}
		throw new RunProblem(asked
			? `${label} wasn’t back after ${HANDOFF_TIMEOUT_MS / 60_000} minutes. Your app wasn’t changed.`
			: `Couldn’t reach ${label} for ${HANDOFF_TIMEOUT_MS / 60_000} minutes. Your app wasn’t changed.`, { server: true, unreachable: true });
	}

	function forgetResult() {
		try { deps.takeResult(); } catch { }
	}

	async function offerRetry(retry) {
		if (run || asking || !retry || typeof retry.target !== "string") return;
		asking = true;
		let choice;
		try {
			choice = await deps.confirm({
				type: "warning",
				message: "The app update didn’t finish.",
				detail: `LearnHarness is still on ${deps.appVersion} and ${serverLabel(retry.updated ?? retry.server)} is on ${retry.target}. Install LearnHarness ${retry.target} again? Only this app restarts.`,
				buttons: ["Try Again", "Later"], defaultId: 1, cancelId: 1,
			});
		} finally { asking = false; }
		if (choice !== 0) return;
		run = { target: retry.target, step: "downloading" };
		try {
			await deps.updater.downloadExact(retry.target);
			run.step = "restarting";
			deps.saveResult({ savedAt: deps.now(), server: deps.selection()?.origin ?? retry.server, updated: retry.updated ?? retry.server, from: deps.appVersion, target: retry.target, retried: true });
			run.installFailed = async () => {
				run = null;
				forgetResult();
				await retryFailed(retry);
			};
			deps.updater.installPinned(retry.target);
		} catch {
			run = null;
			forgetResult();
			await retryFailed(retry);
		}
	}

	function retryFailed(retry) {
		return deps.tell({ message: "Couldn’t install the app update.", detail: `LearnHarness is still on ${deps.appVersion} and ${serverLabel(retry.updated ?? retry.server)} is on ${retry.target}. Use Update everything to try again.` });
	}

	async function start(answered) {
		const selection = deps.selection();
		if (!selection) return;
		const release = hold(selection.origin);
		try { await startWith(selection, answered); } finally { release(); }
	}
	async function startWith(selection, answered) {
		const label = serverLabel(selection.origin);
		let target;
		try {
			target = await deps.updater.pin();
		} catch {
			target = null;
		}
		if (!target || !isNewerVersion(target, deps.appVersion)) {
			await deps.tell({ message: "LearnHarness is up to date.", detail: "No newer version of this app was found." });
			return;
		}
		let server;
		try {
			server = await serverUpdates(selection.origin, selection.token);
		} catch (error) {
			await deps.tell({ message: "Couldn’t update everything.", detail: error.message });
			return;
		}
		if (sameTrack(server.runningVersion, target) && isNewerVersion(server.runningVersion, target)) {
			await deps.tell({ message: "Couldn’t update everything.", detail: `${label} runs ${server.runningVersion}, newer than this app’s update (${target}). Check for updates again.` });
			return;
		}
		const serverBehind = behindTarget(server.runningVersion, target);
		const running = serverBehind ? await runningCount(selection.origin, selection.token) : 0;
		const text = confirmation({ label, target, serverBehind, running });
		const choice = await deps.confirm(text);
		answered();
		if (choice !== 0) {
			declinedAt = clock();
			return;
		}

		run = { target, step: "downloading" };
		let serverDone = false;
		try {
			try {
				await deps.updater.downloadPinned(target);
			} catch {
				throw new RunProblem("Couldn’t download the app update. Nothing was changed.");
			}
			if (serverBehind) {
				await updateServer(selection, label, target, typeof server.instance === "string" ? server.instance : null);
				serverDone = true;
			}
			run.step = "restarting";
			const countdown = (deps.timeoutSignal ?? AbortSignal.timeout)(RESTART_DELAY_MS);
			const later = await deps.confirm({
				message: serverBehind ? `${label} is on ${target}.` : `LearnHarness ${target} is ready.`,
				detail: `LearnHarness restarts in ${RESTART_DELAY_MS / 1000} seconds to finish updating.`,
				buttons: ["Restart now", "Later"],
				signal: countdown,
			});
			if (later === 1 && !countdown.aborted) {
				run = null;
				if (serverBehind) deps.reconnect(selection.origin, target);
				return;
			}
			deps.saveResult({ savedAt: deps.now(), server: deps.selection()?.origin ?? selection.origin, updated: selection.origin, from: deps.appVersion, target });
			run.installFailed = async () => {
				run = null;
				forgetResult();
				if (serverDone) {
					deps.reconnect(selection.origin, target);
					await offerRetry({ target, server: selection.origin, updated: selection.origin });
				} else {
					await deps.tell({ message: "Couldn’t update everything.", detail: "Couldn’t install the app update. Try again." });
				}
			};
			deps.updater.installPinned(target);
		} catch (error) {
			const saved = run?.step === "restarting";
			run = null;
			if (saved) forgetResult();
			if (serverDone) {
				deps.reconnect(selection.origin, target);
				await offerRetry({ target, server: selection.origin, updated: selection.origin });
				return;
			}
			const problem = error instanceof RunProblem ? error : new RunProblem("Update everything stopped. Nothing was changed.");
			if (problem.server) deps.fail(selection.origin, { kind: problem.kind, message: problem.message });
			else await deps.tell({ message: "Couldn’t update everything.", detail: problem.message });
		}
	}

	/** What main's Update everything dialog shows (revision PR 7; T3's UpdateEverythingDialog.tsx at
	 *  df09ced7): the rows of what this run would update. Main pins the version and reads the server
	 *  itself; nothing comes from the page. `target` and `serverOnly`: a Retry of that server, with the
	 *  same version, and this app left out (T3's retryFailedUpdateRunServers). Returns { plan },
	 *  { done } (Retry: the server is already on the target) or { error } (what to tell).
	 *
	 *  With no newer app version, the target is this app's own version and the plan moves only the
	 *  server, which this app never restarts for. T3's target is `localUpdateVersion ?? APP_VERSION`
	 *  and it offers the run while a server is behind it (`useUpdateEverything.ts:57`, `:104` at
	 *  df09ced7), installing locally only when the app has an update (SidebarUpdatePill.tsx:373-386).
	 *  Only for an app whose updater is on and a server on its own release track. */
	async function makePlan(selection, { target: pinned = null, serverOnly: retry = false } = {}) {
		const label = serverLabel(selection.origin);
		const upToDate = { error: { title: "LearnHarness is up to date.", detail: "No newer version of this app was found." } };
		let target = pinned;
		let serverOnly = retry;
		// The app has nothing newer: the server catches up with the app, as in T3.
		let appCurrent = false;
		if (!target) {
			try { target = await deps.updater.pin(); } catch { target = null; }
			if (!target || !isNewerVersion(target, deps.appVersion)) {
				if (!canPlanServerOnly(deps.updater.state())) return upToDate;
				target = deps.appVersion;
				serverOnly = true;
				appCurrent = true;
			}
		}
		let server;
		try { server = await serverUpdates(selection.origin, selection.token); } catch (error) {
			return { error: { title: "Couldn’t update everything.", detail: error.message, kind: error instanceof RunProblem ? error.kind : "retry" } };
		}
		if (appCurrent && !(sameTrack(target, server.runningVersion) && isNewerVersion(target, server.runningVersion))) return upToDate;
		if (sameTrack(server.runningVersion, target) && isNewerVersion(server.runningVersion, target)) {
			const newer = target === deps.appVersion ? `this app (${target})` : `this app’s update (${target})`;
			return { error: { title: "Couldn’t update everything.", detail: `${label} runs ${server.runningVersion}, newer than ${newer}. Check for updates again.` } };
		}
		const serverBehind = behindTarget(server.runningVersion, target);
		if (retry && !serverBehind) {
			if (server.runningVersion === target) return { done: true };
			return { error: { title: "Couldn’t update everything.", detail: `${label} runs ${server.runningVersion}, which this app can’t update to ${target}.` } };
		}
		const manual = serverBehind && server.status === "disabled";
		const reason = manual ? (typeof server.message === "string" && server.message.trim() ? server.message.trim().slice(0, 200) : "needs a manual update") : null;
		const disabledReason = manual ? `Update ${label} from its own Settings first.` : null;
		if (serverOnly && manual) return { error: { title: "Couldn’t update everything.", detail: disabledReason } };
		const running = serverBehind && !manual ? await runningCount(selection.origin, selection.token) : 0;
		const rows = [
			...(serverBehind && !manual ? [{ label, app: "server", running }] : []),
			...(serverOnly ? [] : [{ label: "This app", app: "this-app", running: 0 }]),
		];
		return {
			plan: {
				target, label, serverBehind: serverBehind && !manual, serverOnly,
				before: typeof server.instance === "string" ? server.instance : null, beforeVersion: server.runningVersion,
				view: { version: target, rows, running, skipped: manual ? [{ label, reason }] : [], disabledReason },
			},
		};
	}

	async function confirmedInApp(selection, plan) {
		const answer = await deps.askInApp(selection, plan.view);
		const keyboard = answer?.keyboard === true;
		if (plan.view.disabledReason || !(answer === true || answer?.update === true)) {
			declinedAt = clock();
			return { confirmed: false, keyboard };
		}
		const now = deps.selection();
		return { confirmed: !!now && now.win === selection.win && now.origin === selection.origin && now.token === selection.token, keyboard };
	}

	async function countdown(selection, label, target, serverBehind, after) {
		run.phase = "countdown";
		run.restartAt = null;
		if (!(await pageShows(run, selection, after))) {
			const signal = (deps.timeoutSignal ?? AbortSignal.timeout)(RESTART_DELAY_MS);
			const later = await deps.confirm({
				message: serverBehind ? `${label} is on ${target}.` : `LearnHarness ${target} is ready.`,
				detail: `LearnHarness restarts in ${RESTART_DELAY_MS / 1000} seconds to finish updating.`,
				buttons: ["Restart now", "Later"],
				signal,
			});
			return !(later === 1 && !signal.aborted);
		}
		run.restartAt = deps.now() + RESTART_DELAY_MS;
		const signal = (deps.timeoutSignal ?? AbortSignal.timeout)(RESTART_DELAY_MS);
		return new Promise((resolve) => {
			const decide = (restart) => {
				decideRestart = null;
				signal.removeEventListener("abort", ran);
				resolve(restart);
			};
			const ran = () => decide(true);
			if (signal.aborted) return decide(true);
			signal.addEventListener("abort", ran, { once: true });
			decideRestart = decide;
		});
	}

	const newResult = (fields, selection = null, after = null) => ({
		id: ++results, localVersion: null, updatedServers: 0, failures: [], ...fields,
		page: selection && after ? { win: selection.win, generation: after.generation } : null,
	});

	/** An in-page run: the same steps as the native one (download, the server to exactly the
	 *  target, its commit, then this app), shown in the page's capsule. `serverOnly` (Retry): only
	 *  the server, as T3 retries a failed server; this app stays as it is. Everything up to the
	 *  first await runs at once, so the run is reserved before the caller lets go. */
	async function runInPage(selection, chosen, { serverOnly = false, keyboard = false } = {}) {
		const { target, label, serverBehind } = chosen;
		const machine = serverBehind ? { label, status: "waiting", startedAt: deps.now(), failure: null, covered: false } : null;
		run = { target, step: serverOnly ? "updating" : "downloading", inPage: true, serverOnly, keyboard, phase: "servers", localVersion: serverOnly ? null : target, restartAt: null, machines: machine ? [machine] : [] };
		const release = hold(selection.origin);
		let serverDone = false;
		let after = null;
		try {
			if (!serverOnly) {
				try {
					await deps.updater.downloadPinned(target);
				} catch {
					throw new RunProblem("Couldn’t download the app update. Nothing was changed.");
				}
			}
			if (machine) {
				machine.startedAt = deps.now();
				await updateServer(selection, label, target, chosen.before, machine, chosen.beforeVersion);
				machine.status = "done";
				serverDone = true;
				if (machine.covered) after = await reconnect(selection, target);
			}
			if (serverOnly) {
				run = null;
				result = newResult({ updatedServers: 1 }, selection, after);
				return;
			}
			if (!(await countdown(selection, label, target, serverDone, after))) {
				run = null;
				if (serverDone) result = newResult({ updatedServers: 1 }, selection, after);
				return;
			}
			run.phase = "installing";
			run.restartAt = null;
			run.step = "restarting";
			deps.saveResult({ savedAt: deps.now(), server: deps.selection()?.origin ?? selection.origin, updated: selection.origin, from: deps.appVersion, target, inPage: true, updatedServers: serverDone ? 1 : 0 });
			run.installFailed = async () => {
				run = null;
				forgetResult();
				if (serverDone) await offerRetry({ target, server: selection.origin, updated: selection.origin });
				else result = newResult({ failures: ["This app: Couldn’t install the app update. Try again."] });
			};
			deps.updater.installPinned(target);
		} catch (error) {
			const saved = run?.step === "restarting";
			run = null;
			if (saved) forgetResult();
			if (serverDone) {
				await offerRetry({ target, server: selection.origin, updated: selection.origin });
				return;
			}
			const problem = error instanceof RunProblem ? error : new RunProblem("Update everything stopped. Nothing was changed.");
			if (machine && problem.server && problem.kind === "retry" && !problem.unreachable) {
				machine.status = "failed";
				machine.failure = problem.message;
				const failedRun = { origin: selection.origin, target, label, keyboard, phase: "servers", localVersion: null, restartAt: null, machines: [machine] };
				kept = failedRun;
				const failures = [`${label}: ${problem.message}`];
				if (!machine.covered) result = newResult({ failures });
				else {
					release();
					const shownAfter = await reconnect(selection, problem.version ?? chosen.beforeVersion ?? target);
					if (kept === failedRun) result = newResult({ failures }, selection, shownAfter);
					if (!(await pageShows(failedRun, selection, shownAfter)) && kept === failedRun && stillOn(selection)) {
						kept = null;
						result = null;
						deps.fail(selection.origin, { kind: problem.kind, message: problem.message });
					}
				}
			} else if (problem.server) {
				deps.fail(selection.origin, { kind: problem.kind, message: problem.message });
			} else {
				result = newResult({ failures: [`This app: ${problem.message}`] });
			}
		} finally { release(); }
	}

	async function askThenRun(selection, plan, options) {
		askingServerOnly = options?.serverOnly === true;
		let answer;
		try { answer = await confirmedInApp(selection, plan); } finally { askingServerOnly = false; }
		const { confirmed, keyboard } = answer;
		// `dialog`: this answer is the dialog's (the page puts focus back as T3 does after one).
		if (!confirmed) return { started: false, keyboard, dialog: true };
		kept = null;
		result = null;
		void runInPage(selection, plan, { ...options, keyboard }).catch(() => {});
		return { started: true, keyboard, dialog: true };
	}

	return {
		status,
		async everything() {
			if (run || asking) return { error: BUSY };
			if (tooSoon()) return { error: TOO_SOON };
			const selection = deps.selection();
			if (!selection) return { error: NO_SERVER };
			asking = true;
			try {
				const release = hold(selection.origin);
				let made;
				try { made = await makePlan(selection); } finally { release(); }
				if (made.error) return { error: { title: made.error.title, detail: made.error.detail } };
				return await askThenRun(selection, made.plan, { serverOnly: made.plan.serverOnly });
			} finally { asking = false; }
		},
		ready(from) {
			for (const wait of [...waits]) {
				if (deps.page && (from?.win !== wait.win || !(from.generation >= wait.generation))) continue;
				wait.settle(true);
			}
		},
		later() { decideRestart?.(false); },
		async retry() {
			if (run || asking) return { error: BUSY };
			if (tooSoon()) return { error: TOO_SOON };
			const selection = deps.selection();
			if (!kept || !selection || selection.origin !== kept.origin) return { error: NOTHING_TO_RETRY };
			asking = true;
			const failed = kept;
			try {
				const release = hold(selection.origin);
				let made;
				try { made = await makePlan(selection, { target: failed.target, serverOnly: true }); } finally { release(); }
				if (kept !== failed) return { started: false };
				if (made.done) {
					// Back on the target by now: done (T3's retryFailedUpdateRunServers).
					if (kept === failed) kept = null;
					result = newResult({ updatedServers: 1 });
					return { started: false };
				}
				if (made.error) {
					if (made.error.kind === "pair") {
						kept = null;
						deps.fail(selection.origin, { kind: "pair", message: made.error.detail });
						return { started: false };
					}
					return { error: { title: made.error.title, detail: made.error.detail } };
				}
				return await askThenRun(selection, made.plan, { serverOnly: true });
			} finally { asking = false; }
		},
		dismiss() {
			if (run || !kept) return;
			const dropped = kept;
			kept = null;
			for (const wait of [...waits]) if (wait.source === dropped) wait.settle(false);
		},
		takeResult(from) {
			const taken = resultFor(from);
			if (taken) result = null;
			return taken && { localVersion: taken.localVersion, updatedServers: taken.updatedServers, failures: taken.failures };
		},
		running: () => run !== null || asking,
		restartsApp: () => (run ? run.serverOnly : asking && askingServerOnly) !== true,
		/** Main recovered from an installer error (T3's recoverFailedInstall): a run waiting on its
		 *  app install ends with a retryable failure instead of "Restarting" for good. */
		installFailed() {
			const fail = run?.step === "restarting" ? run.installFailed : null;
			if (fail) void fail();
		},
		server: () => holding?.origin ?? null,
		check() {
			if (!run) deps.updater.check();
		},
		download() {
			// Also a retry of a failed download (T3's download retry), never a dead click.
			if (!run && hasDownloadableOffer(deps.updater.state())) deps.updater.download();
		},
		/** Settings' This app Install (revision PR 5): only this app, after T3's confirm. Main asks,
		 *  never the page, and the page names nothing. Resolves once the confirm is answered. */
		async installApp() {
			if (run || asking || !hasInstallableDownload(deps.updater.state())) return;
			asking = true;
			let choice;
			try {
				const state = deps.updater.state();
				choice = await deps.confirm(installAppConfirmation(state.downloadedVersion ?? state.version));
			} finally {
				asking = false;
			}
			if (choice === 0 && !run && hasInstallableDownload(deps.updater.state())) deps.updater.install();
		},
		async install() {
			if (tooSoon()) return;
			if (run || asking) return;
			asking = true;
			let answered;
			const decided = new Promise((resolve) => { answered = resolve; });
			void start(answered).catch(() => {}).finally(answered);
			try { await decided; } finally { asking = false; }
		},
		offerRetry,
		async afterLaunch(launch) {
			if (launch?.retry) return offerRetry(launch.retry);
			if (launch?.retryFailed) return retryFailed(launch.retryFailed);
		},
		takeLaunch() {
			let saved = null;
			try { saved = deps.takeResult(); } catch { return null; }
			if (!saved || typeof saved.server !== "string" || typeof saved.target !== "string" || typeof saved.savedAt !== "number") return null;
			if (deps.now() - saved.savedAt > SAVED_RESULT_MAX_AGE_MS) return null;
			const applied = deps.appVersion === saved.target;
			// The in-page run's result toast, kept across the restart (T3's saved result,
			// updateEverythingRun.tsx:188-265 at df09ced7).
			if (applied && saved.inPage === true) result = newResult({ localVersion: saved.target, updatedServers: saved.updatedServers === 1 ? 1 : 0 });
			const missed = applied ? null : { target: saved.target, server: saved.server, updated: typeof saved.updated === "string" ? saved.updated : saved.server };
			return {
				server: saved.server,
				retry: saved.retried === true ? null : missed,
				...(saved.retried === true ? { retryFailed: missed } : {}),
			};
		},
	};
}

module.exports = { createUpdateEverything, serverLabel, confirmation, installAppConfirmation, HANDOFF_TIMEOUT_MS, RESTART_DELAY_MS, SAVED_RESULT_MAX_AGE_MS, INSTALL_VERSION_PATH, PAGE_READY_TIMEOUT_MS, ASK_COOLDOWN_MS };
