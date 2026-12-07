/**
 * IN-APP UPDATER for self-hosted installs (self-hosting plan, part A2;
 * the T3 Code split: the server checks, downloads, stages and decides
 * WHEN; the `lh` launcher validates, snapshots, trials, commits or rolls
 * back). Active only when the launcher started this server
 * (LH_SELFHOST=1 plus an IPC channel). Under `npm run dev`, `npm start`
 * and the desktop app it reports "disabled" and does nothing.
 *
 * State uses the desktop's UpdateState vocabulary
 * (components/settings/update-settings.tsx) with the same revision rule,
 * so the existing banner and Settings row render it unchanged. Changes are
 * announced on the event bus ("update-changed"); clients fetch
 * GET /api/updates (notify, then fetch).
 *
 * T3 style (docs/specs/t3-style-updates.md): check 15 s after start and
 * every 4 hours. A check that finds a newer version offers it ("available", with its
 * notes); it downloads only when the user clicks Download (download(), POST
 * /api/updates/download) and applies ONLY when the user clicks Install. A
 * server started by an update checks 15 s after the launcher commits it
 * instead.
 * Checks keep running while a version is offered or ready, and a newer
 * nightly replaces it; install() re-checks first, downloading a newer offer
 * itself. Applying = asking the launcher over IPC ("request-update"). The
 * launcher owns runtime/service-state.json; this module only reads it.
 *
 * Every feed it reads is signed (docs/decisions/0001-signed-self-host-updates.md):
 * fetchLatest and fetchRelease refuse one without a trusted signature, with the
 * reason as the state's message, and a version counts as on disk only with a
 * verified-signature record. A feed signed more than a week ago sets
 * feedWarning.
 */
import { emit } from "../core/events.ts";
import { shouldReportDownloadProgress as sharedShouldReportDownloadProgress } from "../../electron/update-machine.cjs";
import type { ReleaseNoteGroup } from "../core/release-notes.ts";
import { feedNotesToGroups, groupsBetween, mergeNotesCache, readUpdateRecord, writeUpdateRecord } from "./update-records.ts";
import { listChats } from "./chats.ts";
import { compactionInFlight } from "./compaction.ts";
import { activityFeed } from "./observability.ts";
import { isTurnRunning } from "./turn-liveness.ts";
import { ENV, FEED_SIGNATURES, parseParentMessage, type ChildMessage } from "../../selfhost/src/protocol.ts";
import { isFeedRefusal, staleFeedWarning } from "../../selfhost/src/feed-signature.ts";
import {
	compareVersions,
	currentArch,
	DEFAULT_FEED_URL,
	fetchLatest,
	fetchRelease,
	isExactVersion,
	isVerifiedInstall,
	readProvenance,
	readState,
	stageVersion,
	type DownloadBytes,
	type LatestFeed,
	type ServiceState,
	type StageOptions,
} from "../../selfhost/src/release.ts";

export type SelfUpdateStatus = "idle" | "checking" | "available" | "downloading" | "up-to-date" | "downloaded" | "error" | "disabled";

export interface UpdateNotice {
	kind: "rolled-back";
	version: string;
	text: string;
	at: number;
}

export interface SelfUpdateState {
	status: SelfUpdateStatus;
	version: string | null;
	revision: number;
	instance: string;
	runningVersion: string;
	committed: boolean;
	pinned: { version: string; error: string | null; id: string } | null;
	downloadPercent: number | null;
	preparing: boolean;
	message: string | null;
	/** The version a check offered ("available"), kept while it downloads and once it is ready;
	 *  null with nothing offered (T3's availableVersion). */
	availableVersion: string | null;
	/** "download" while an offer stays "available" after its download failed, so the button
	 *  retries it ("Download failed for X. Click to retry.", T3's errorContext); else null. */
	errorContext: "download" | null;
	notice: UpdateNotice | null;
	releaseNotes: ReleaseNoteGroup[];
	omittedReleaseCount: number;
	feedWarning: string | null;
	feedRefusal: string | null;
}

export const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;
/** The first check runs this long after start (T3's 15 s after launch), or for a server
 *  started by an update, this long after the launcher commits it. */
export const CHECK_AFTER_START_MS = 15_000;
export const CHECK_AFTER_COMMIT_MS = CHECK_AFTER_START_MS;

export const shouldReportDownloadProgress: (current: number | null, next: number | null) => boolean = sharedShouldReportDownloadProgress;

export const noticeId = (notice: UpdateNotice) => `${notice.kind}:${notice.version}:${notice.at}`;

export interface SelfUpdaterDeps {
	enabled: boolean;
	currentVersion: string;
	home: string;
	feedUrl: string;
	trialUpdateId?: string;
	send(message: ChildMessage): void;
	onParentMessage(cb: (message: unknown) => void): void;
	fetchLatest(feedUrl: string): Promise<LatestFeed>;
	fetchRelease(version: string, feedUrl: string): Promise<LatestFeed>;
	stage(feed: LatestFeed, badVersions: readonly string[], onBytes?: DownloadBytes, onPhase?: StageOptions["onProgress"]): Promise<void>;
	isInstalled(version: string): boolean;
	isStale(feed: LatestFeed): boolean;
	readState(): ServiceState | undefined;
	mergeNotes(groups: ReleaseNoteGroup[]): void;
	dismissedNotice(): string | undefined;
	recordDismissedNotice(id: string): void;
	waitUntilServing(): Promise<void>;
	notify(): void;
	now(): number;
	setTimeout(cb: () => void, ms: number): unknown;
	clearTimeout(handle: unknown): void;
}

export function createSelfUpdater(deps: SelfUpdaterDeps) {
	let state: SelfUpdateState = {
		status: deps.enabled ? "idle" : "disabled", version: null, revision: 0, instance: globalThis.crypto.randomUUID(), runningVersion: deps.currentVersion, committed: !deps.trialUpdateId, pinned: null, downloadPercent: null, preparing: false, message: null, availableVersion: null, errorContext: null, notice: null, releaseNotes: [], omittedReleaseCount: 0, feedWarning: null, feedRefusal: null,
	};
	let checkTimer: unknown;
	let firstCheckTimer: unknown;
	let checking: Promise<void> | undefined;
	let requested = false;
	let pinnedRequest: string | null = null;
	let started = false;
	let offer: LatestFeed | null = null;
	const staged = new Map<string, Pick<SelfUpdateState, "releaseNotes" | "omittedReleaseCount"> & { withdrawn: boolean }>();
	let checkRuns = 0;
	let lastReadRun = 0;
	let lastCheckError: string | null = null;
	let downloading: Promise<void> | undefined;

	const set = (next: Partial<SelfUpdateState>) => {
		state = { ...state, ...next, revision: state.revision + 1 };
		if (state.status !== "downloading") state = { ...state, downloadPercent: null, preparing: false };
		if (state.status !== "available") state = { ...state, errorContext: null };
		deps.notify();
	};

	/** Stage `feed`, moving the progress ring while this download is the one shown. A new
	 *  state (and update event) only at each whole 10% and at 100%, as T3 broadcasts it.
	 *  Once the bytes are in (the checksum, then the unpack) the ring is full: "Preparing update". */
	const stage = (feed: LatestFeed, bad: readonly string[]) => {
		const shown = () => state.status === "downloading" && state.version === feed.version;
		return deps.stage(feed, bad, (received, total) => {
			if (!shown() || state.preparing) return;
			const percent = total ? Math.min(100, (received / total) * 100) : null;
			if (shouldReportDownloadProgress(state.downloadPercent, percent)) set({ downloadPercent: percent });
		}, (phase) => {
			if (phase !== "downloading" && shown() && !state.preparing) set({ downloadPercent: 100, preparing: true });
		});
	};

	const requestUpdate = (version: string, shown: Partial<SelfUpdateState> = {}) => {
		if (requested) return;
		requested = true;
		set({ status: "downloaded", version, message: `Restarting to install version ${version}…`, ...shown });
		try {
			deps.send({ type: "request-update", targetVersion: version });
		} catch (error) {
			requested = false;
			set({ status: "error", message: `Couldn't reach the launcher: ${error instanceof Error ? error.message : String(error)}` });
		}
	};

	const notesFor = (feed: LatestFeed) => {
		const groups = feedNotesToGroups(feed.notes ?? [], { version: feed.version, releasedAt: feed.publishedAt });
		try { deps.mergeNotes(groups); } catch { }
		const known = isExactVersion(deps.currentVersion);
		return groupsBetween(groups, known ? deps.currentVersion : undefined, feed.version);
	};

	const runCheck = async (): Promise<void> => {
		if (!deps.enabled || requested) return;
		const run = ++checkRuns;
		const ready = state.status === "downloaded" && state.version ? state.version : null;
		const kept = ready ?? (state.status === "available" && offer ? offer.version : null);
		if (!kept) set({ status: "checking", message: null });
		try {
			const feed = await deps.fetchLatest(deps.feedUrl);
			if (requested) return;
			lastReadRun = run;
			lastCheckError = null;
			const feedWarning = staleFeedWarning(feed.signedAt, deps.now());
			if (feedWarning !== state.feedWarning || state.feedRefusal !== null) set({ feedWarning, feedRefusal: null });
			for (const [version, entry] of staged) {
				if (version === feed.version) entry.withdrawn = false;
				else if (compareVersions(version, feed.version) > 0) entry.withdrawn = true;
			}
			const known = isExactVersion(deps.currentVersion);
			const bad = deps.readState()?.badVersions ?? [];
			// Nothing newer to offer (the release was pulled, or the feed rolled back): T3's
			// reduceOnNoUpdate clears an offer that isn't downloaded. A version shown as downloaded
			// stays shown (T3 keeps a download through "no update"); Install's own check is what
			// decides what it installs, and this answer never makes it fall back.
			const skipped = bad.includes(feed.version);
			if ((known && compareVersions(feed.version, deps.currentVersion) <= 0) || (skipped && !ready)) {
				if (ready) return;
				offer = null;
				set({ status: "up-to-date", version: null, availableVersion: null, message: skipped ? `Version ${feed.version} failed to start earlier and is skipped.` : null, releaseNotes: [], omittedReleaseCount: 0 });
				return;
			}
			const stale = deps.isStale(feed);
			if (ready && ((feed.version === ready && !stale) || skipped)) {
				if (!skipped) set(notesFor(feed));
				return;
			}
			// Otherwise the feed's version is what shows, with its own notes, even below a ready one
			// (T3's reduceDesktopUpdateStateOnUpdateAvailable, apps/desktop/src/updates/updateMachine.ts:89-111
			// at df09ced7: "downloaded" only when the downloaded version is that version). A ready
			// version the feed went below is withdrawn (marked above), never Install's fallback.
			const notes = notesFor(feed);
			// Already on disk (staged before a restart): ready at once. Otherwise offered exactly as the
			// feed now names it, asset included (T3's reduceOnUpdateAvailable), never downloaded here.
			if (deps.isInstalled(feed.version) && !stale) {
				offer = null;
				staged.set(feed.version, { ...notes, withdrawn: false });
				set({ status: "downloaded", version: feed.version, availableVersion: feed.version, message: null, ...notes });
			} else {
				staged.delete(feed.version);
				offer = feed;
				set({ status: "available", version: feed.version, availableVersion: feed.version, message: null, errorContext: null, ...notes });
			}
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			lastCheckError = message;
			if (isFeedRefusal(error)) set({ feedRefusal: message });
			if (!kept) set({ status: "error", message });
		}
	};

	/** Stage the offered version (the Download click). A failure keeps the offer with the
	 *  download context, so the button retries it (T3's reduceOnDownloadFailure). */
	const runDownload = async (): Promise<void> => {
		if (!deps.enabled || requested) return;
		const feed = offer;
		if (state.status !== "available" || !feed || feed.version !== state.version) return;
		set({ status: "downloading", message: null, errorContext: null, downloadPercent: null, preparing: false });
		try {
			await stage(feed, deps.readState()?.badVersions ?? []);
		} catch (error) {
			if (!requested) set({ status: "available", message: error instanceof Error ? error.message : String(error), errorContext: "download" });
			return;
		}
		if (requested) return;
		if (offer === feed) offer = null;
		staged.set(feed.version, { releaseNotes: state.releaseNotes, omittedReleaseCount: state.omittedReleaseCount, withdrawn: false });
		set({ status: "downloaded", version: feed.version, availableVersion: feed.version, message: null });
	};

	const check = (): Promise<void> => {
		if (!checking) {
			const pending: Promise<void> = runCheck().finally(() => { if (checking === pending) checking = undefined; });
			checking = pending;
		}
		return checking;
	};

	const download = (): Promise<void> => {
		if (downloading) return downloading;
		const pending: Promise<void> = (checking ?? Promise.resolve()).then(runDownload, runDownload).finally(() => {
			if (checking === pending) checking = undefined;
			if (downloading === pending) downloading = undefined;
		});
		checking = pending;
		downloading = pending;
		return pending;
	};

	const newestStaged = (): string | null => {
		const bad = deps.readState()?.badVersions ?? [];
		const known = isExactVersion(deps.currentVersion);
		const valid = [...staged].filter(([, entry]) => !entry.withdrawn).map(([version]) => version).filter((version) => deps.isInstalled(version) && !bad.includes(version) && (!known || compareVersions(version, deps.currentVersion) > 0));
		return valid.sort(compareVersions).at(-1) ?? null;
	};

	const scheduleChecks = () => {
		const loop = () => {
			checkTimer = deps.setTimeout(() => {
				void check();
				loop();
			}, CHECK_INTERVAL_MS);
		};
		loop();
	};

	const onParent = (raw: unknown) => {
		const message = parseParentMessage(raw);
		if (!message) return;
		if (message.type === "update-accepted") {
			set({ message: state.version ? `Installing version ${state.version}…` : "Installing the update…" });
		} else if (message.type === "update-rejected") {
			requested = false;
			const ours = state.pinned && pinnedRequest === state.pinned.id;
			pinnedRequest = null;
			set({ status: "error", message: message.reason, ...(ours && state.pinned ? { pinned: { ...state.pinned, error: message.reason } } : {}) });
		} else if (message.type === "committed") {
			set({ committed: true, status: "up-to-date", version: null, message: `Updated to version ${deps.currentVersion}.`, releaseNotes: [], omittedReleaseCount: 0 });
			// A trial skips the startup check; once it is the active server it checks like any other
			// start, after a pause: the launcher prunes leftover *.tmp version folders right after the
			// commit, which would delete a download being unpacked (T3 also waits 15 s after launch).
			firstCheckTimer = deps.setTimeout(() => { void check(); }, CHECK_AFTER_COMMIT_MS);
		}
	};

	const adoptServiceState = () => {
		const update = deps.readState()?.update;
		if (!update) return;
		if (update.status === "rolled-back" && update.fromVersion === deps.currentVersion) {
			const text = `Update to version ${update.targetVersion} failed to start and was rolled back.${update.reason ? ` (${update.reason})` : ""}`;
			const notice: UpdateNotice = { kind: "rolled-back", version: update.targetVersion, text, at: update.at };
			let dismissed: string | undefined;
			try { dismissed = deps.dismissedNotice(); } catch { dismissed = undefined; }
			if (dismissed === noticeId(notice)) return;
			set({ status: "error", version: null, message: text, notice });
		}
	};

	return {
		state: (): SelfUpdateState => state,
		busy: (): boolean => checking !== undefined,
		check,
		download,
		async install(): Promise<void> {
			if (!deps.enabled || requested) return;
			while (checking) await checking.catch(() => {});
			if (requested) return;
			const before = checkRuns;
			await check();
			if (requested) return;
			if (lastReadRun <= before) {
				if (state.status !== "error") set({ status: "error", message: lastCheckError ?? "Couldn't check for updates." });
				return;
			}
			const offered = state.status === "available" ? state.version : null;
			if (state.status === "available") await download();
			if (requested) return;
			if (state.status === "downloaded" && state.version) {
				requestUpdate(state.version);
				return;
			}
			const failed = offered && state.status === "available" && state.version === offered && state.errorContext === "download";
			const fallback = failed ? newestStaged() : null;
			if (offered && fallback && compareVersions(offered, fallback) > 0) {
				const entry = staged.get(fallback);
				requestUpdate(fallback, { availableVersion: fallback, releaseNotes: entry?.releaseNotes ?? [], omittedReleaseCount: entry?.omittedReleaseCount ?? 0 });
			}
		},
		startInstallVersion(target: string): { refused: string | null; done: Promise<string | null> } {
			const answer = (refused: string | null) => ({ refused, done: Promise.resolve(refused) });
			if (!deps.enabled) return answer("This server isn't run by the lh launcher, so it can't update itself.");
			if (!isExactVersion(target)) return answer("The requested target is not an exact version.");
			if (requested) {
				if (state.version !== target) return answer("Another update is already starting.");
				if (state.pinned?.version !== target || state.pinned.error) {
					const id = globalThis.crypto.randomUUID();
					pinnedRequest = id;
					set({ pinned: { version: target, error: null, id } });
				}
				return answer(null);
			}
			if (state.pinned && !state.pinned.error) return answer(state.pinned.version === target ? null : "Another update is already starting.");
			if (!isExactVersion(deps.currentVersion)) return answer("This server's version is unknown.");
			const order = compareVersions(target, deps.currentVersion);
			if (order === 0) return answer(null);
			if (order < 0) return answer(`This server already runs ${deps.currentVersion}, newer than ${target}.`);
			const bad = deps.readState()?.badVersions ?? [];
			if (bad.includes(target)) return answer(`Version ${target} failed to start on this server earlier.`);
			const id = globalThis.crypto.randomUUID();
			set({ pinned: { version: target, error: null, id } });
			const failed = (message: string) => {
				set({ status: "error", message, pinned: { version: target, error: message, id } });
				return message;
			};
			const joined = () => {
				pinnedRequest = id;
				return null;
			};
			const run = async (): Promise<string | null> => {
				if (requested) return state.version === target ? joined() : failed("Another update is already starting.");
				try {
					if (!deps.isInstalled(target)) {
						const feed = await deps.fetchRelease(target, deps.feedUrl);
						set({ status: "downloading", version: target, message: null, downloadPercent: null, preparing: false, ...notesFor(feed) });
						await stage(feed, bad);
					}
				} catch (error) {
					return failed(error instanceof Error ? error.message : String(error));
				}
				if (requested) return state.version === target ? joined() : failed("Another update is already starting.");
				pinnedRequest = id;
				requestUpdate(target);
				if (requested) return null;
				pinnedRequest = null;
				return failed(state.message ?? "Couldn't reach the launcher.");
			};
			const done = (checking ?? Promise.resolve()).then(run);
			const slot: Promise<void> = done.then(() => {}, () => {}).finally(() => { if (checking === slot) checking = undefined; });
			checking = slot;
			return { refused: null, done };
		},
		dismissNotice(): void {
			if (!state.notice) return;
			try { deps.recordDismissedNotice(noticeId(state.notice)); } catch { }
			const text = state.notice.text;
			set({ notice: null, ...(state.message === text ? { message: null } : {}), ...(state.status === "error" && state.message === text ? { status: "idle" as const } : {}) });
		},
		start(): void {
			if (!deps.enabled || started) return;
			started = true;
			deps.onParentMessage(onParent);
			adoptServiceState();
			if (deps.trialUpdateId) {
				const id = deps.trialUpdateId;
				void deps.waitUntilServing().then(
					() => deps.send({ type: "prepared", updateId: id }),
					() => { },
				);
			} else {
				firstCheckTimer = deps.setTimeout(() => { void check(); }, CHECK_AFTER_START_MS);
			}
			scheduleChecks();
		},
		stop(): void {
			if (checkTimer !== undefined) deps.clearTimeout(checkTimer);
			if (firstCheckTimer !== undefined) deps.clearTimeout(firstCheckTimer);
		},
	};
}

export type SelfUpdater = ReturnType<typeof createSelfUpdater>;

export interface RunningWork {
	kind: "turn" | "compaction" | "job" | "plugin-worker" | "extraction";
	title: string;
}

export function runningWork(): RunningWork[] {
	const items: RunningWork[] = [];
	for (const chat of listChats()) {
		const title = chat.title ?? chat.id;
		if (isTurnRunning(chat.id)) items.push({ kind: "turn", title });
		if (compactionInFlight(chat.id)) items.push({ kind: "compaction", title });
	}
	const feed = activityFeed();
	for (const job of feed.jobs) items.push({ kind: "job", title: job.title });
	for (const worker of feed.pluginWorkers) items.push({ kind: "plugin-worker", title: worker.title });
	for (const extraction of feed.extractions) items.push({ kind: "extraction", title: extraction.title });
	return items;
}

export function appIsIdle(): boolean {
	return runningWork().length === 0;
}

const KEY = Symbol.for("learnharness.self-updater");
const store = globalThis as typeof globalThis & { [KEY]?: SelfUpdater };

function selfhostEnabled(): boolean {
	return process.env[ENV.selfhost] === "1" && typeof process.send === "function" && typeof process.env[ENV.home] === "string";
}

async function waitUntilServing(): Promise<void> {
	const port = process.env.PORT ?? "3000";
	const deadline = Date.now() + 10 * 60 * 1000;
	while (Date.now() < deadline) {
		try {
			const response = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(5000) });
			if (response.ok) return;
		} catch { }
		await new Promise((resolve) => setTimeout(resolve, 1000));
	}
	throw new Error("server never answered /api/health");
}

export function selfUpdater(): SelfUpdater {
	const existing = store[KEY];
	if (existing) return existing;
	const enabled = selfhostEnabled();
	const home = process.env[ENV.home] ?? "";
	const arch = currentArch();
	const updater = createSelfUpdater({
		enabled: enabled && arch !== undefined,
		currentVersion: process.env.LH_VERSION ?? "",
		home,
		feedUrl: process.env[ENV.feedUrl] || DEFAULT_FEED_URL,
		trialUpdateId: process.env[ENV.trialUpdateId] || undefined,
		send: (message) => {
			if (!process.send) throw new Error("no launcher IPC channel");
			process.send(message);
		},
		onParentMessage: (cb) => { process.on("message", cb); },
		fetchLatest: (url) => fetchLatest(url),
		fetchRelease: (version, url) => fetchRelease(version, url),
		stage: async (feed, badVersions, onBytes, onPhase) => {
			if (!arch) throw new Error("This platform has no self-hosted builds.");
			await stageVersion(home, feed, arch, { badVersions, onBytes, onProgress: onPhase, replaceStale: true });
		},
		isInstalled: (version) => isVerifiedInstall(home, version),
		isStale: (feed) => {
			const asset = arch ? feed.assets[arch] : undefined;
			const recorded = readProvenance(home, feed.version)?.sha256;
			return !!asset && recorded !== undefined && recorded !== asset.sha256 && isVerifiedInstall(home, feed.version);
		},
		readState: () => {
			try { return readState(home); } catch { return undefined; }
		},
		mergeNotes: (groups) => mergeNotesCache(groups),
		dismissedNotice: () => readUpdateRecord().dismissedNotice,
		recordDismissedNotice: (id) => { writeUpdateRecord({ dismissedNotice: id }); },
		waitUntilServing,
		notify: () => emit("update-changed", {}),
		now: () => Date.now(),
		setTimeout: (cb, ms) => {
			const handle = setTimeout(cb, ms);
			handle.unref?.();
			return handle;
		},
		clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
	});
	store[KEY] = updater;
	return updater;
}

export function healthIdle(appIdle: boolean, updateBusy: boolean): boolean {
	return appIdle && !updateBusy;
}

export function publicUpdateState(state: SelfUpdateState): SelfUpdateState {
	return {
		...state,
		message: state.status === "error" || state.errorContext ? null : state.message,
		feedRefusal: null,
		pinned: state.pinned ? { ...state.pinned, error: state.pinned.error ? "The update failed." : null } : null,
		notice: state.notice ? { ...state.notice, text: `Update to version ${state.notice.version} failed to start and was rolled back.` } : null,
	};
}

export function healthSnapshot({ details = false }: { details?: boolean } = {}): { ok: true; version: string; selfhost: boolean; idle: boolean; feedSignatures: number; update: SelfUpdateState } {
	const updater = selfUpdater();
	const update = updater.state();
	return {
		ok: true,
		version: process.env.LH_VERSION ?? "",
		selfhost: selfhostEnabled(),
		idle: healthIdle(appIsIdle(), updater.busy()),
		feedSignatures: FEED_SIGNATURES,
		update: details ? update : publicUpdateState(update),
	};
}
