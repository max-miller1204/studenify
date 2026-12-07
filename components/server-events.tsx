"use client";

import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";
import { SERVER_EVENT_TYPES, type ServerEventType, type ServerEvents } from "@/src/core";

export interface NotifySource {
	close(): void;
	onOpen(cb: () => void): void;
	onEvent(name: string, cb: (data: string) => void): void;
}

/** A closed channel waits this long before opening a new one, doubling per
 *  failed try up to REOPEN_MAX_MS (T3's connection supervisor:
 *  packages/client-runtime/src/connection/supervisor.ts). */
export const REOPEN_INITIAL_MS = 1_000;
export const REOPEN_MAX_MS = 5 * 60_000;

export interface EventsChannelDeps {
	create(url: string): EventSource;
	checkSession(): Promise<{ authenticated?: boolean }>;
	reload(): void;
	setTimeout(cb: () => void, ms: number): unknown;
	clearTimeout(handle: unknown): void;
	isHidden(): boolean;
	onVisible(cb: () => void): () => void;
}

const browserDeps = (): EventsChannelDeps => ({
	create: (url) => new EventSource(url),
	checkSession: () => fetch("/api/auth/session", { cache: "no-store" }).then((res) => res.json()),
	reload: () => window.location.reload(),
	setTimeout: (cb, ms) => window.setTimeout(cb, ms),
	clearTimeout: (handle) => window.clearTimeout(handle as number),
	isHidden: () => document.visibilityState === "hidden",
	onVisible: (cb) => {
		const listener = () => { if (document.visibilityState === "visible") cb(); };
		document.addEventListener("visibilitychange", listener);
		return () => document.removeEventListener("visibilitychange", listener);
	},
});

export function openEventsChannel(deps: EventsChannelDeps = browserDeps()): NotifySource {
	const listeners: Array<[string, (data: string) => void]> = [];
	let onOpen: (() => void) | undefined;
	let closed = false;
	let reopenTimer: unknown;
	let delay = REOPEN_INITIAL_MS;
	let es: EventSource;
	let checking = false;
	const reopenNow = () => {
		if (reopenTimer !== undefined) deps.clearTimeout(reopenTimer);
		reopenTimer = undefined;
		if (!closed) connect();
	};
	const scheduleReopen = () => {
		if (closed || reopenTimer !== undefined || deps.isHidden()) return;
		const wait = delay;
		delay = Math.min(delay * 2, REOPEN_MAX_MS);
		reopenTimer = deps.setTimeout(() => {
			reopenTimer = undefined;
			if (!closed && !deps.isHidden()) connect();
		}, wait);
	};
	const connect = () => {
		const source = deps.create("/api/events");
		es = source;
		source.onopen = () => { delay = REOPEN_INITIAL_MS; onOpen?.(); };
		for (const [name, cb] of listeners) source.addEventListener(name, (ev) => cb((ev as MessageEvent).data));
		source.addEventListener("error", () => {
			if (source.readyState === 2 && source === es) scheduleReopen();
			if (checking) return;
			checking = true;
			void deps.checkSession()
				.then((state) => { if (state.authenticated === false) deps.reload(); })
				.catch(() => { })
				.finally(() => { checking = false; });
		});
	};
	connect();
	const offVisible = deps.onVisible(() => { if (es.readyState === 2) reopenNow(); });
	return {
		close: () => {
			closed = true;
			offVisible();
			if (reopenTimer !== undefined) deps.clearTimeout(reopenTimer);
			es.close();
		},
		onOpen: (cb) => {
			onOpen = cb;
		},
		onEvent: (name, cb) => {
			listeners.push([name, cb]);
			es.addEventListener(name, (ev) => cb((ev as MessageEvent).data));
		},
	};
}

export function createNotifyHub() {
	const byType = new Map<string, Set<(data: never) => void>>();
	const resyncs = new Set<() => void>();
	return {
		subscribe<K extends ServerEventType>(type: K, cb: (payload: ServerEvents[K]) => void) {
			const set = byType.get(type) ?? new Set<(data: never) => void>();
			byType.set(type, set);
			const slot = cb as unknown as (data: never) => void;
			set.add(slot);
			return () => set.delete(slot);
		},
		onResync(cb: () => void) {
			resyncs.add(cb);
			return () => resyncs.delete(cb);
		},
		dispatch(name: string, raw: string) {
			const set = byType.get(name);
			if (!set) return;
			let payload: unknown;
			try {
				payload = JSON.parse(raw);
			} catch (err) {
				console.error(`[events] unparseable frame for ${name}:`, err);
				return;
			}
			for (const cb of [...set]) {
				try {
					(cb as unknown as (data: unknown) => void)(payload);
				} catch (err) {
					console.error(`[events] ${name} handler failed:`, err);
				}
			}
		},
		fireOpen() {
			for (const cb of [...resyncs]) {
				try {
					cb();
				} catch (err) {
					console.error("[events] resync handler failed:", err);
				}
			}
		},
	};
}

export function wireSource(source: NotifySource, hub: ReturnType<typeof createNotifyHub>): () => void {
	for (const name of SERVER_EVENT_TYPES) source.onEvent(name, (raw) => hub.dispatch(name, raw));
	source.onOpen(() => hub.fireOpen());
	return () => source.close();
}

const EventsContext = createContext<ReturnType<typeof createNotifyHub> | null>(null);

export function useNotifyHub() { return useContext(EventsContext); }

export function ServerEventsProvider({ children, connect }: { children: ReactNode; connect?: () => NotifySource }) {
	const hub = useMemo(() => createNotifyHub(), []);
	useEffect(() => wireSource((connect ?? openEventsChannel)(), hub), [hub, connect]);
	return <EventsContext.Provider value={hub}>{children}</EventsContext.Provider>;
}

export function useServerEvent<K extends ServerEventType>(type: K, cb: (payload: ServerEvents[K]) => void): void {
	const hub = useContext(EventsContext);
	if (!hub) throw new Error("useServerEvent requires <ServerEventsProvider>");
	const cbRef = useRef(cb);
	cbRef.current = cb;
	useEffect(() => {
		const off = hub.subscribe(type, (payload) => cbRef.current(payload));
		return () => {
			off();
		};
	}, [hub, type]);
}

export function useServerResync(cb: () => void): void {
	const hub = useContext(EventsContext);
	if (!hub) throw new Error("useServerResync requires <ServerEventsProvider>");
	const cbRef = useRef(cb);
	cbRef.current = cb;
	useEffect(() => {
		const off = hub.onResync(() => cbRef.current());
		return () => {
			off();
		};
	}, [hub]);
}
