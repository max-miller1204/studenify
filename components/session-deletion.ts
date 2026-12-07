import { forgetStoredAttachments } from "@/lib/attachment-drafts";
import { forgetComposerDraft } from "@/lib/composer-drafts";

const inFlight = new Map<string, Promise<boolean>>();
const deleted = new Set<string>();
const reads = new Map<string, Set<AbortController>>();
const DELETE_KEY = "lh:session-deleted";
const listening = new WeakSet<Window>();
const channels = new WeakMap<Window, BroadcastChannel>();
const seen = new Set<string>();

type DeletionNotice = { ids: string[]; nonce: string };

function applyDeletion(chatId: string): void {
	deleted.add(chatId);
	for (const controller of reads.get(chatId) ?? []) controller.abort();
	reads.delete(chatId);
	forgetComposerDraft(chatId);
	forgetStoredAttachments(chatId);
}

function receiveDeletion(value: unknown): void {
	if (!value || typeof value !== "object") return;
	const notice = value as Partial<DeletionNotice>;
	if (typeof notice.nonce !== "string" || !Array.isArray(notice.ids) || !notice.ids.every(id => typeof id === "string") || seen.has(notice.nonce)) return;
	seen.add(notice.nonce);
	for (const id of notice.ids) applyDeletion(id);
	notifySessionsDeleted(notice.ids);
}

export function listenForDeletions(): void {
	if (typeof window === "undefined" || listening.has(window)) return;
	listening.add(window);
	try {
		if (typeof window.BroadcastChannel === "function" && !("unref" in window.BroadcastChannel.prototype)) {
			const channel = new window.BroadcastChannel(DELETE_KEY);
			channel.onmessage = event => receiveDeletion(event.data);
			channels.set(window, channel);
		}
	} catch { }
	window.addEventListener("storage", event => {
		if (event.key !== DELETE_KEY || !event.newValue) return;
		try { receiveDeletion(JSON.parse(event.newValue)); } catch { }
	});
}

function publishDeletions(ids: readonly string[]): void {
	if (!ids.length || typeof window === "undefined") return;
	listenForDeletions();
	const notice: DeletionNotice = { ids: [...ids], nonce: `${Date.now()}-${Math.random()}` };
	seen.add(notice.nonce);
	try { channels.get(window)?.postMessage(notice); } catch { }
	try { window.localStorage.setItem(DELETE_KEY, JSON.stringify(notice)); } catch { }
}

listenForDeletions();

export function registerSessionRead(chatId: string, controller: AbortController): () => void {
	if (deleted.has(chatId) || inFlight.has(chatId)) {
		controller.abort();
		return () => {};
	}
	let active = reads.get(chatId);
	if (!active) reads.set(chatId, active = new Set());
	active.add(controller);
	return () => {
		active.delete(controller);
		if (active.size === 0 && reads.get(chatId) === active) reads.delete(chatId);
	};
}

const never = () => new Promise<never>(() => {});

function beginDelete(chatId: string, publish: boolean): (wasDeleted: boolean) => void {
	listenForDeletions();
	let settle!: (wasDeleted: boolean) => void;
	const pending = new Promise<boolean>((resolve) => { settle = resolve; });
	inFlight.set(chatId, pending);
	const active = reads.get(chatId);
	reads.delete(chatId);
	for (const controller of active ?? []) controller.abort();
	let done = false;
	return (wasDeleted) => {
		if (done) return;
		done = true;
		if (wasDeleted) {
			applyDeletion(chatId);
			if (publish) publishDeletions([chatId]);
		}
		if (inFlight.get(chatId) === pending) inFlight.delete(chatId);
		settle(wasDeleted);
	};
}

export function beginSessionDelete(chatId: string): (wasDeleted: boolean) => void {
	return beginDelete(chatId, true);
}

export function beginSessionDeletes(chatIds: readonly string[]): (deletedIds: readonly string[]) => void {
	const settles = chatIds.map((id) => [id, beginDelete(id, false)] as const);
	return (deletedIds) => {
		const gone = new Set(deletedIds);
		for (const [id, done] of settles) done(gone.has(id));
		publishDeletions(chatIds.filter(id => gone.has(id)));
	};
}

export function isSessionDeleted(chatId: string): boolean {
	listenForDeletions();
	return deleted.has(chatId);
}

export const SESSIONS_DELETED_EVENT = "lh:sessions-deleted";

export function notifySessionsDeleted(ids: readonly string[], options?: { refresh?: boolean }): void {
	const refresh = options?.refresh ?? false;
	if ((ids.length === 0 && !refresh) || typeof window === "undefined") return;
	window.dispatchEvent(new CustomEvent<{ ids: string[]; refresh?: boolean }>(SESSIONS_DELETED_EVENT, { detail: { ids: [...ids], refresh } }));
}

export function sessionReadHold(chatId: string): Promise<void> | null {
	if (deleted.has(chatId)) return never();
	const pending = inFlight.get(chatId);
	if (!pending) return null;
	return pending.then((wasDeleted) => (wasDeleted ? never() : undefined));
}

/** After a delete: when the open session (`pathname`) is one of `deletedIds`,
 *  drop its view at once (`drop`, before the navigation commits, so its
 *  timers can't fetch it) and leave with `replace`, never push: Back must not
 *  lead to a session that no longer exists (T3 Code's rule). Always refresh
 *  the router when provided so Next.js drops deleted sessions from its client
 *  back/forward cache before an older history entry can be revisited. */
export function leaveDeletedSession(
	pathname: string,
	deletedIds: Iterable<string>,
	drop: (id: string) => void,
	replace: (href: string) => void,
	refresh?: () => void,
): void {
	const gone = new Set(deletedIds);
	if (gone.size === 0) return;
	const openId = pathname.startsWith("/chat/") ? pathname.slice("/chat/".length) : null;
	if (openId !== null && gone.has(openId)) {
		drop(openId);
		replace("/");
	}
	refresh?.();
}
