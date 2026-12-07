"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { MenuShell } from "@/components/menu-shell";
import { CLOSE_UPDATE_POPOVERS, UPDATE_PORTALS, closeMenuToRow, createNeighborHandoff, createRowFocusKeeper, focusWhenLost, footerStops, isMenuKey, keepFooterKeys, keepRowKeys, releaseRowAfterPointerClose, sidebarStopProps, swallowNextContextMenu, tabIntoList, tabThroughFooter, tabThroughList, trackInputModality, watchFooterFocus } from "@/components/sidebar-keyboard";
import { DeleteFolderDialog, DeleteSessionDialog, folderDeleteCopy, type DeleteDialogCopy } from "@/components/delete-session-dialog";
import { leaveDeletedSession, SESSIONS_DELETED_EVENT } from "@/components/session-deletion";
import type { ChatDeleteMode, ThemeMode } from "@/src/core";
import { DumbbellIcon, FolderPlusIcon, PanelLeftCloseIcon, PlusIcon, SearchIcon, SettingsIcon } from "lucide-react";
import { ActivitySection } from "@/components/activity-dock";
import { CoverageMenuBlock } from "@/components/extraction-coverage";
import { LhMark } from "@/components/lh-mark";
import { BrailleSpinner } from "@/components/braille-spinner";
import { KeyboardShortcuts } from "@/components/keyboard-shortcuts";
import { SettingsDialogProvider, useSettingsDialog } from "@/components/settings/settings-dialog.tsx";
import { SidebarUpdatePill } from "@/components/sidebar-update-pill";
import WhatsNewDialog from "@/components/whats-new-dialog";
import { Toaster } from "@/components/ui/toast";
import { UpdateLaunchNotice } from "@/components/update-toasts";
import { Hint } from "@/components/ui/hint";
import { SidebarContext, SidebarToggle, useSidebar } from "@/components/sidebar-toggle";
import { timeAgo } from "@/components/time-ago";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { buildSessionTree, flattenSessionTree, folderDeletionScope, placementOf, type FolderDeletionScope, type SessionTreeNode } from "@/src/core";
import { useSourceDirectory } from "@/components/source-directory";
import { NewFolderRow, SidebarFolderRow, SidebarFolderRule, SidebarRootDrop, SIDEBAR_COMPACT_ROW, sidebarNameFont, sidebarRail, sidebarRowBox, useOpenFolders, useSidebarDrop } from "@/components/sidebar-folders";
import { useAppearance } from "@/components/settings/appearance";
import { SourceDragRow } from "@/components/source-folder-tree";
import { OverlayScrollArea } from "@/components/overlay-scroll";
import { useServerEvent, useServerResync } from "@/components/server-events";
import type { ChatListItem } from "@/src/core";
import { kbdEventForAction } from "@/src/core";
import { notifySettingsSaved } from "@/components/settings-signal";
import { SIDEBAR_AUTOCLOSE, SIDEBAR_CLOSED_ATTR, SIDEBAR_STORAGE_KEY, sidebarStoredOpen } from "@/components/sidebar-boot";
import { PluginWidgets } from "@/components/plugins";
import { PluginSidebarActions } from "@/components/plugin-chrome";
import { HostContentRootContext, HostRouteLifetimeProvider } from "@/components/host-content-root";
import { isInteractionScopeEligible } from "@/components/plugin-input-focus";
import { InteractionLayersProvider, useInteractionLayers, useOptionalInteractionLayers } from "@/components/interaction-layers";
import { StartupMessage, type StartupMessageOffer } from "@/components/startup-message";

const STORAGE_KEY = SIDEBAR_STORAGE_KEY;

import type { ChatGPTControlBridge, NativeSubscriptionControlBridge } from "@/src/core";
import type { DesktopUpdateBridge, UpdateActionResult, UpdateCheckResult, UpdateState } from "@/components/settings/update-settings.tsx";
import { FilePathDropZone } from "@/components/file-path-drop-zone";

const IS_ELECTRON = typeof navigator !== "undefined" && navigator.userAgent.includes("Electron");

declare global {
	interface Window {
		lh?: {
			platform?: string;
			getPathForFile?: (file: File) => string;
			chooseAttachmentFolder?: () => Promise<string | null>;
			subscriptionTransport?: "desktop" | "web";
			openSubscriptionBrowser?: (action: string) => Promise<void>;
			chatgpt?: ChatGPTControlBridge;
			subscriptions?: NativeSubscriptionControlBridge;
			expandWindow?: () => void;
			desktopUpdate?: DesktopUpdateBridge;
			chatgptSignIn?: {
				start: (accountId?: string) => Promise<{ ok: true } | { error: string }>;
				cancel: () => Promise<{ ok: true; ended: boolean }>;
			};
			setAppearance?: (a: { mode: ThemeMode; background: string }) => void;
			onZoom?: (cb: (factor: number) => void) => () => void;
			getZoom?: () => Promise<number>;
			onUpdateStatus?: (cb: (status: UpdateState) => void) => () => void;
			getUpdateState?: () => Promise<UpdateState>;
			/** A manual check; resolves once it ended, whether one ran (T3's { checked }). Older apps resolve nothing. */
			checkForUpdates?: () => Promise<UpdateCheckResult | void>;
			installUpdate?: (source?: "sidebar") => Promise<boolean>;
			claimUpdateNotice?: (key: string) => Promise<boolean>;
			ackUpdateNotice?: (key: string) => Promise<boolean>;
			/** Download the "available" update (downloads happen only on click); resolves T3's
			 *  { accepted, completed } with the state. Older apps resolve nothing. */
			downloadUpdate?: () => Promise<UpdateActionResult | void>;
			takeStartupMessage?: () => Promise<StartupMessageOffer | null>;
			dismissStartupMessage?: (id: string) => Promise<boolean>;
		};
	}
}

export { SidebarToggle, timeAgo, useSidebar };

export function SidebarProvider({ children }: { children: React.ReactNode }) {
	useEffect(() => {
		const bridge = window.lh?.chatgpt;
		if (!bridge) return;
		const off = bridge.onChange(() => notifySettingsSaved("keys"));
		notifySettingsSaved("keys");
		return off;
	}, []);
	const [open, setOpen] = useState(true);
	const [narrow, setNarrow] = useState(false);
	const [mounted, setMounted] = useState(false);

	useEffect(() => {
		if (IS_ELECTRON) {
			document.documentElement.classList.add("lh-electron");
			document.documentElement.dataset.lhPlatform = window.lh?.platform ?? "";
		}

		const setZoomVar = (factor: number) =>
			document.documentElement.style.setProperty("--lh-zoom", String(factor));
		const off = window.lh?.onZoom?.(setZoomVar);
		void window.lh?.getZoom?.().then(setZoomVar);

		setOpen(sidebarStoredOpen(localStorage.getItem(STORAGE_KEY)));
		setMounted(true);
		return () => off?.();
	}, []);

	useEffect(() => {
		if (!IS_ELECTRON) return;
		const onResize = () => setNarrow(window.innerWidth < SIDEBAR_AUTOCLOSE);
		onResize();
		window.addEventListener("resize", onResize);
		return () => window.removeEventListener("resize", onResize);
	}, []);

	const rendered = open && !narrow;
	useLayoutEffect(() => {
		if (!mounted) return;
		if (rendered) document.documentElement.removeAttribute(SIDEBAR_CLOSED_ATTR);
		else document.documentElement.setAttribute(SIDEBAR_CLOSED_ATTR, "closed");
	}, [mounted, rendered]);

	const toggle = useCallback(() => {
		if (narrow && !open) {
			localStorage.setItem(STORAGE_KEY, "0");
			setOpen(true);
			window.lh?.expandWindow?.();
			return;
		}
		setOpen((v) => {
			localStorage.setItem(STORAGE_KEY, v ? "0" : "1");
			return !v;
		});
	}, [narrow, open]);

	useEffect(() => {
		const event = kbdEventForAction("toggle-sidebar");
		const onToggle = () => toggle();
		window.addEventListener(event, onToggle);
		return () => window.removeEventListener(event, onToggle);
	}, [toggle]);

	return (
		<SidebarContext.Provider value={{ open: rendered, toggle }}>
			<div className={cn("flex h-dvh", mounted && "[&_.sidebar-motion]:transition-[width,margin,opacity]")}>{children}</div>
		</SidebarContext.Provider>
	);
}

function SessionStatus({ busy }: { busy: boolean }) {
	if (!busy) return null;
	return <BrailleSpinner />;
}

function sessionMeta(chat: ChatListItem): string {
	if (chat.compacting) return `Compacting context · ${timeAgo(chat.updatedAt)}`;
	if (chat.pendingQuestion) return `Waiting for input · ${timeAgo(chat.updatedAt)}`;
	if ((chat.kind ?? "teach") === "practice" && chat.pendingProblem) {
		return `Problem waiting · ${timeAgo(chat.updatedAt)}`;
	}
	if (chat.busy) return "Working…";
	return timeAgo(chat.updatedAt);
}

export function SessionRow({
	chat,
	active,
	onOpen,
	kbdSelected = false,
	onContextMenu,
	depth = 0,
	compact = false,
}: {
	chat: ChatListItem;
	compact?: boolean;
	active: boolean;
	onOpen: () => void;
	depth?: number;
	kbdSelected?: boolean;
	/** Right-click, the Menu key or Shift+F10 opens the context menu (wave 6:
	 *  Rename / Delete; the keys after T3's sidebar rows, #302). */
	onContextMenu?: (e: React.SyntheticEvent<HTMLButtonElement>) => void;
}) {
	return (
		<button
			type="button"
			onClick={onOpen}
			onContextMenu={onContextMenu}
			onKeyDown={(e) => {
				if (!onContextMenu || !isMenuKey(e)) return;
				e.preventDefault();
				swallowNextContextMenu();
				onContextMenu(e);
			}}
			{...sidebarStopProps}
			data-testid={kbdSelected ? "session-row-kbd" : "session-row"}
			data-session-id={chat.id}
			className={cn(
				"relative flex w-full items-center gap-2 pr-3 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
				compact ? SIDEBAR_COMPACT_ROW : "py-2",
				active && "bg-accent",
				kbdSelected && !active && "bg-accent/60 ring-1 ring-inset ring-border",
			)}
			style={{ paddingLeft: sidebarRowBox(depth).paddingLeft }}
		>
			<SessionStatus busy={chat.busy || chat.compacting} />
			<span className="min-w-0 flex-1">
				<span className={cn("block truncate", sidebarNameFont(compact))}>{chat.title}</span>
				{!compact && <span className="block text-xs text-muted-foreground">{sessionMeta(chat)}</span>}
			</span>
			{(chat.kind ?? "teach") === "practice" && (
				<DumbbellIcon className="size-3.5 shrink-0 text-muted-foreground/70" aria-label="Practice session" />
			)}
		</button>
	);
}

export function RenameRow({ chat, onCommit, onCancel, depth = 0, compact = false }: { chat: ChatListItem; onCommit: (next: string) => void; onCancel: () => void; depth?: number; compact?: boolean }) {
	const [draft, setDraft] = useState(chat.title);
	const interactions = useOptionalInteractionLayers();
	const inputRef = useRef<HTMLInputElement | null>(null);
	useEffect(() => {
		const el = inputRef.current;
		if (el) {
			el.focus();
			el.select();
		}
	}, []);
	return (
		<div
			data-testid="session-rename-row"
			className={cn("relative flex w-full items-center bg-accent pr-3", compact ? SIDEBAR_COMPACT_ROW : "py-2")}
			style={{ paddingLeft: sidebarRowBox(depth).paddingLeft }}
		>
			<span className="flex min-w-0 w-full flex-col">
				<input
					ref={inputRef}
					value={draft}
					spellCheck={false}
					onChange={(e) => setDraft(e.target.value)}
					onBlur={() => onCommit(draft)}
					onKeyDown={(e) => {
						if (e.key === "Enter") e.currentTarget.blur();
						if (e.key === "Escape") {
							if (interactions && !interactions.isElementEligible(e.currentTarget)) return;
							interactions?.claimEscape(e);
							e.stopPropagation();
							onCancel();
						}
					}}
					aria-label="Rename session"
					data-testid="session-rename-input"
					className={cn("w-full min-w-0 truncate border-0 border-b border-border bg-transparent px-0 text-foreground outline-none", compact ? sidebarNameFont(true) : "lh-input")}
				/>
				{!compact && <span className="block truncate text-xs text-muted-foreground">{sessionMeta(chat)}</span>}
			</span>
		</div>
	);
}

export type SessionKindFilter = "teach" | "all" | "practice";
const KIND_FILTER_KEY = "lh:session-kind-filter";

function SessionsSidebar({ onViewedSessionDeleted }: { onViewedSessionDeleted: (id: string) => void }) {
	const { appearance: { compactSessionList } } = useAppearance();
	const interactions = useInteractionLayers();
	const { open, toggle } = useSidebar();
	const [chats, setChats] = useState<ChatListItem[] | null>(null);
	const [query, setQuery] = useState("");
	const [kindFilter, setKindFilter] = useState<SessionKindFilter>("all");
	useEffect(() => {
		const stored = window.localStorage.getItem(KIND_FILTER_KEY);
		if (stored === "teach" || stored === "all" || stored === "practice") setKindFilter(stored);
	}, []);
	const setFilter = useCallback((f: SessionKindFilter) => {
		setKindFilter(f);
		window.localStorage.setItem(KIND_FILTER_KEY, f);
	}, []);
	const pathname = usePathname();
	const router = useRouter();
	const { open: openSettings } = useSettingsDialog();

	const newSession = useCallback(() => {
		router.push("/chat/new");
	}, [router]);

	const { directory, failure: folderFailure, clearFailure: clearFolderFailure, reportFailure: reportFolderFailure, change: changeFolders } = useSourceDirectory(open);
	const organization = directory?.organization;
	const { openFolders, setOpen: setFolderOpen } = useOpenFolders();
	const searching = query.trim() !== "";
	const [searchFolds, setSearchFolds] = useState<{ query: string; ids: ReadonlySet<string> }>({ query: "", ids: new Set() });
	const searchFolded = useCallback((id: string) => searchFolds.query === query && searchFolds.ids.has(id), [searchFolds, query]);
	const isFolderOpen = useCallback((id: string) => searching ? !searchFolded(id) : openFolders.has(id), [searching, searchFolded, openFolders]);
	const toggleFolder = useCallback((id: string) => {
		if (searching) {
			setSearchFolds((previous) => {
				const ids = new Set(previous.query === query ? previous.ids : []);
				if (ids.has(id)) ids.delete(id); else ids.add(id);
				return { query, ids };
			});
			return;
		}
		setFolderOpen(id, !openFolders.has(id));
	}, [searching, query, openFolders, setFolderOpen]);
	const tree = useMemo(() => {
		if (!chats) return null;
		const include = kindFilter === "all" ? undefined : (c: ChatListItem) => (c.kind ?? "teach") === kindFilter;
		return buildSessionTree(chats, organization, { query, include });
	}, [chats, kindFilter, organization, query]);
	const rows = useMemo(() => tree && flattenSessionTree(tree, isFolderOpen), [tree, isFolderOpen]);
	const shown = useMemo(() => rows?.flatMap((r) => r.type === "session" ? [r.session] : []) ?? null, [rows]);

	const refreshInFlightRef = useRef(false);
	const refresh = useCallback(async () => {
		if (refreshInFlightRef.current) return;
		refreshInFlightRef.current = true;
		try {
			const res = await fetch("/api/chats", { cache: "no-store" });
			const d = (await res.json()) as { chats: ChatListItem[] };
			setChats(d.chats);
		} catch {
			setChats((prev) => prev ?? []);
		} finally {
			refreshInFlightRef.current = false;
		}
	}, []);

	useEffect(() => {
		const onRenamed = (e: Event) => {
			const { id, title } = (e as CustomEvent<{ id: string; title: string }>).detail;
			setChats((prev) => (prev ? prev.map((c) => (c.id === id ? { ...c, title } : c)) : prev));
		};
		window.addEventListener("lh:chat-renamed", onRenamed);
		return () => window.removeEventListener("lh:chat-renamed", onRenamed);
	}, []);

	const chatsRef = useRef(chats);
	chatsRef.current = chats;
	useEffect(() => {
		const onTurnState = (e: Event) => {
			const { id, running } = (e as CustomEvent<{ id: string; running: boolean }>).detail;
			if (running) {
				if (chatsRef.current?.some((c) => c.id === id)) {
					setChats((prev) => (prev ? prev.map((c) => (c.id === id ? { ...c, busy: true } : c)) : prev));
				} else {
					void refresh();
				}
				return;
			}
			setChats((prev) => (prev ? prev.map((c) => (c.id === id ? { ...c, busy: false } : c)) : prev));
			void refresh();
		};
		window.addEventListener("lh:turn-state", onTurnState);
		return () => window.removeEventListener("lh:turn-state", onTurnState);
	}, [refresh]);

	const refreshRef = useRef(refresh);
	refreshRef.current = refresh;
	const eventDebounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	const scheduleEventRefresh = () => {
		if (eventDebounceRef.current) clearTimeout(eventDebounceRef.current);
		eventDebounceRef.current = setTimeout(() => {
			eventDebounceRef.current = undefined;
			void refreshRef.current();
		}, 250);
	};
	useServerEvent("chats-changed", scheduleEventRefresh);
	useServerEvent("turn-started", scheduleEventRefresh);
	useServerEvent("turn-settled", scheduleEventRefresh);
	useServerEvent("compaction-changed", scheduleEventRefresh);
	useServerResync(() => void refreshRef.current());
	useEffect(
		() => () => {
			if (eventDebounceRef.current) clearTimeout(eventDebounceRef.current);
		},
		[],
	);

	const [kbdIndex, setKbdIndex] = useState<number | null>(null);
	const searchRef = useRef<HTMLInputElement>(null);
	const listRef = useRef<HTMLDivElement>(null);
	const footerRef = useRef<HTMLDivElement>(null);
	const asideRef = useRef<HTMLElement>(null);
	useLayoutEffect(() => {
		const aside = asideRef.current;
		if (!aside) return;
		if (!open) {
			const active = document.activeElement as HTMLElement | null;
			const needsFocus = !!active && (aside.contains(active) || !!active.closest(UPDATE_PORTALS));
			window.dispatchEvent(new Event(CLOSE_UPDATE_POPOVERS));
			if (needsFocus) {
				const target = document.querySelector<HTMLElement>('[data-testid="composer"] [contenteditable="true"]')
					?? document.querySelector<HTMLElement>('main [tabindex="-1"]')
					?? document.querySelector<HTMLElement>('.lh-closed-toggle button');
				if (target) target.focus({ preventScroll: true });
				else (document.activeElement as HTMLElement | null)?.blur();
			}
		}
		aside.inert = !open;
	}, [open]);
	useEffect(() => footerRef.current ? watchFooterFocus(footerRef.current) : undefined, []);

	const [ctxChatId, setCtxChatId] = useState<string | null>(null);
	const ctxAnchorRef = useRef<HTMLElement | null>(null);
	const [renamingId, setRenamingId] = useState<string | null>(null);
	const [deleting, setDeleting] = useState<ChatListItem | null>(null);
	const deleteOpenerRef = useRef<HTMLElement | null>(null);
	const closeSessionMenu = (then?: () => void) =>
		closeMenuToRow("session-context-menu", ctxAnchorRef.current, () => { setCtxChatId(null); then?.(); });
	const getRows = () => listRef.current?.querySelector('[data-testid="session-rows"]') ?? null;
	const [focusKeeper] = useState(() => createRowFocusKeeper(getRows));
	const [deleteHandoff] = useState(() => createNeighborHandoff(getRows));
	useEffect(() => trackInputModality(), []);
	useEffect(() => focusKeeper.attach(), [focusKeeper]);
	useLayoutEffect(() => { deleteHandoff.afterRender(); focusKeeper.afterRender(searchRef.current); });

	const openContext = (e: React.SyntheticEvent<HTMLButtonElement>, chat: ChatListItem) => {
		e.preventDefault();
		ctxAnchorRef.current = e.currentTarget;
		setCtxFolderId(null);
		setCtxChatId(chat.id);
	};

	useEffect(() => {
		if (ctxChatId === null) return;
		const onPointerDown = (e: PointerEvent) => {
			if (!interactions.isElementEligible(document.querySelector<HTMLElement>('[data-testid="session-context-menu"]'))) return;
			const target = e.target as Node;
			if (target instanceof Element && target.closest("[data-lh-menu]")) return;
			if (ctxAnchorRef.current?.contains(target)) return;
			closeMenuToRow("session-context-menu", ctxAnchorRef.current, () => setCtxChatId(null));
		};
		document.addEventListener("pointerdown", onPointerDown);
		return () => document.removeEventListener("pointerdown", onPointerDown);
	}, [ctxChatId, interactions]);

	const commitRename = useCallback(async (id: string, next: string) => {
		setRenamingId(null);
		focusWhenLost(`[data-testid="session-rows"] [data-session-id="${id}"]`);
		const t = next.trim();
		if (t === "") return;
		try {
			const res = await fetch(`/api/chats/${id}`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ title: t }),
			});
			if (!res.ok) throw new Error(`rename failed: ${res.status}`);
			window.dispatchEvent(new CustomEvent("lh:chat-renamed", { detail: { id, title: t } }));
		} catch (err) {
			console.error("rename failed:", err);
		}
	}, []);

	// Delete success: patch the list instantly (the poll is the backstop),
	// navigate home if the open session died (the chat view unmounts,
	// drafts die with it, no orphan bubbles). The shell drops that view AT
	// ONCE, before the navigation commits: left mounted for that gap, its
	// timers and listeners fetched the deleted session and logged 404s
	// (first-load polish). replace, not push (T3 Code's rule): Back must not
	// lead to a session that no longer exists, and refresh drops older
	// history entries for deleted sessions from Next's client router cache.
	// Then announce the graph revision so the graph view refetches (deletion
	// is the one writer the status poll can't see - no run ever transitions
	// some→none).
	const dropDeletedChats = useCallback((deletedChatIds: string[]) => {
		const gone = new Set(deletedChatIds);
		setChats((prev) => (prev ? prev.filter((c) => !gone.has(c.id)) : prev));
		leaveDeletedSession(pathname, gone, onViewedSessionDeleted, (href) => router.replace(href), () => router.refresh());
	}, [pathname, router, onViewedSessionDeleted]);
	useEffect(() => {
		const onSessionsDeleted = (e: Event) => {
			const detail = (e as CustomEvent<{ ids?: string[]; refresh?: boolean }>).detail;
			if (detail?.ids?.length) dropDeletedChats(detail.ids);
			else if (detail?.refresh) router.refresh();
		};
		window.addEventListener(SESSIONS_DELETED_EVENT, onSessionsDeleted);
		return () => window.removeEventListener(SESSIONS_DELETED_EVENT, onSessionsDeleted);
	}, [dropDeletedChats, router]);
	const onDeleted = useCallback(
		(id: string, _mode: ChatDeleteMode, graphRevision: number) => {
			releaseRowAfterPointerClose(deleteOpenerRef.current);
			setDeleting(null);
			dropDeletedChats([id]);
			window.dispatchEvent(new CustomEvent("lh:graph-revision", { detail: { revision: graphRevision } }));
		},
		[dropDeletedChats],
	);

	useEffect(() => {
		const onFocusSearch = () => {
			if (interactions.getActiveModal() || interactions.getTopLayer()?.kind === "popup") return;
			if (!open) toggle();
			requestAnimationFrame(() => { if (isInteractionScopeEligible(searchRef.current, interactions)) searchRef.current?.focus(); });
		};
		window.addEventListener("lh:kbd-sessions-search", onFocusSearch);
		return () => window.removeEventListener("lh:kbd-sessions-search", onFocusSearch);
	}, [open, toggle, interactions]);

	const kbdId = kbdIndex === null ? null : shown?.[kbdIndex]?.id ?? null;
	useEffect(() => {
		if (kbdId === null) return;
		listRef.current?.querySelector(`[data-session-id="${CSS.escape(kbdId)}"]`)?.scrollIntoView({ block: "nearest" });
	}, [kbdId]);

	useEffect(() => {
		if (!open) return;
		void refresh();
	}, [open, pathname, refresh]);

	const folderDrop = useSidebarDrop(organization, changeFolders);
	const [creatingFolder, setCreatingFolder] = useState<{ parentId: string | null } | null>(null);
	const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
	const [ctxFolderId, setCtxFolderId] = useState<string | null>(null);
	const [deletingFolder, setDeletingFolder] = useState<{ id: string; name: string; copy: DeleteDialogCopy; scope: FolderDeletionScope } | null>(null);
	const folderAnchorRef = useRef<HTMLElement | null>(null);
	const folderDeleteOpenerRef = useRef<HTMLElement | null>(null);
	const closeFolderMenu = (then?: () => void) =>
		closeMenuToRow("folder-context-menu", folderAnchorRef.current, () => { setCtxFolderId(null); then?.(); });
	const openFolderContext = (e: React.SyntheticEvent<HTMLButtonElement>, id: string) => {
		e.preventDefault();
		folderAnchorRef.current = e.currentTarget;
		setCtxChatId(null);
		setCtxFolderId(id);
	};
	useEffect(() => {
		if (ctxFolderId === null) return;
		const onPointerDown = (e: PointerEvent) => {
			if (!interactions.isElementEligible(document.querySelector<HTMLElement>('[data-testid="folder-context-menu"]'))) return;
			const target = e.target as Node;
			if (target instanceof Element && target.closest("[data-lh-menu]")) return;
			if (folderAnchorRef.current?.contains(target)) return;
			closeMenuToRow("folder-context-menu", folderAnchorRef.current, () => setCtxFolderId(null));
		};
		document.addEventListener("pointerdown", onPointerDown);
		return () => document.removeEventListener("pointerdown", onPointerDown);
	}, [ctxFolderId, interactions]);
	const onFolderDeleted = useCallback(({ deletedChatIds, graphRevision }: { deletedChatIds: string[]; graphRevision: number }) => {
		releaseRowAfterPointerClose(folderDeleteOpenerRef.current);
		setDeletingFolder(null);
		dropDeletedChats(deletedChatIds);
		window.dispatchEvent(new CustomEvent("lh:graph-revision", { detail: { revision: graphRevision } }));
	}, [dropDeletedChats]);
	const deleteFolder = (id: string) => {
		if (!directory) return;
		const organization = directory.organization;
		const folder = organization.folders.find((f) => f.id === id);
		const scope = folderDeletionScope(directory, id);
		if (!folder || !scope) return;
		const row = folderAnchorRef.current;
		const dialog = scope.chatIds.length > 0;
		closeFolderMenu(() => {
			if (!dialog || !row) return;
			row.focus({ preventScroll: true });
			deleteHandoff.arm(row);
			folderDeleteOpenerRef.current = row;
		});
		clearFolderFailure();
		if (!dialog) {
			void fetch(`/api/graph/sources/folders/${encodeURIComponent(id)}?mode=preserve-graph`, {
				method: "DELETE",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(scope),
			})
				.then(async (res) => { if (!res.ok) reportFolderFailure(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `Could not delete the folder (${res.status}).`); })
				.catch(() => reportFolderFailure("Could not delete the folder — network error."));
			return;
		}
		const copy = folderDeleteCopy({
			sessions: scope.chatIds.length,
			subfolders: scope.folderIds.length - 1,
			notes: scope.noteIds.length,
			parentName: folder.parentId === null ? null : organization.folders.find((f) => f.id === folder.parentId)?.name ?? null,
		});
		setDeletingFolder({ id, name: folder.name, copy, scope });
	};

	const renderTree = (nodes: SessionTreeNode<ChatListItem>[], depth: number): React.ReactNode => nodes.map((node, index) => {
		if (node.type === "session") {
			const c = node.session;
			const placedIn = organization ? placementOf(organization, c.id)?.folderId ?? null : null;
			return (
				<SourceDragRow key={c.id} kind="source" id={c.id} name={c.title} enabled={Boolean(organization) && renamingId !== c.id}
					className="relative" style={{ marginLeft: sidebarRowBox(depth).marginLeft }} {...folderDrop.dropProps(placedIn)}>
					{renamingId === c.id ? (
						<RenameRow
							chat={c}
							depth={depth}
							compact={compactSessionList}
							onCommit={(next) => void commitRename(c.id, next)}
							onCancel={() => { setRenamingId(null); focusWhenLost(`[data-testid="session-rows"] [data-session-id="${c.id}"]`); }}
						/>
					) : (
						<SessionRow
							chat={c}
							depth={depth}
							compact={compactSessionList}
							active={pathname === `/chat/${c.id}`}
							kbdSelected={kbdId === c.id}
							onOpen={() => {
								setKbdIndex(null);
								router.push(`/chat/${c.id}`);
							}}
							onContextMenu={(e) => openContext(e, c)}
						/>
					)}
				</SourceDragRow>
			);
		}
		const folder = node.folder;
		const folderOpen = isFolderOpen(folder.id);
		const creatingHere = creatingFolder?.parentId === folder.id;
		const contentsShown = folderOpen && (node.children.length > 0 || creatingHere);
		return (
			<div key={folder.id} data-testid={`sidebar-folder-branch-${folder.id}`} className="relative" {...folderDrop.dropProps(folder.id)}>
				{nodes[index - 1]?.type !== "folder" && <SidebarFolderRule depth={depth} edge="top" />}
				{contentsShown && (
					<div aria-hidden="true" data-testid={`sidebar-folder-thread-${folder.id}`} className="pointer-events-none absolute top-[23px] bottom-0 w-px bg-border/50"
						style={{ left: sidebarRail(depth) }} />
				)}
				<SidebarFolderRow
					folder={folder}
					depth={depth}
					open={folderOpen}
					compact={compactSessionList}
					draggable={Boolean(organization)}
					dropActive={folderDrop.dropTarget === folder.id}
					renaming={renamingFolderId === folder.id}
					onToggle={() => toggleFolder(folder.id)}
					onContextMenu={(e) => openFolderContext(e, folder.id)}
					onRename={(name) => changeFolders({ action: "rename-folder", id: folder.id, name })}
					onRenameDone={() => { setRenamingFolderId(null); focusWhenLost(`button[data-testid="sidebar-folder-${folder.id}"]`); }}
				/>
				{folderOpen && creatingHere && (
					<NewFolderRow depth={depth + 1} compact={compactSessionList} onDone={() => { setCreatingFolder(null); focusWhenLost(`button[data-testid="sidebar-folder-${folder.id}"]`); }}
						onCreate={(name) => changeFolders({ action: "create-folder", name, parentId: folder.id })} />
				)}
				{folderOpen && renderTree(node.children, depth + 1)}
				<SidebarFolderRule depth={depth} edge="bottom" />
			</div>
		);
	});

	return (
		<aside
			ref={asideRef}
			className="sidebar-motion shrink-0 overflow-hidden duration-200 w-72 sidebar-closed:w-0"
			aria-hidden={!open}
		>
			<div className="flex h-full w-72 flex-col border-r bg-background">
				<div className="lh-drag lh-lights-gutter flex items-center justify-between px-4 py-3">
					<Hint
						label="Home"
						action="jump-graph"
						side="right"
					>
						<Link
							href="/"
							aria-label="Home"
							className="lh-no-drag flex size-9 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50"
						>
							<LhMark className="size-6" />
						</Link>
					</Hint>
					<Hint label="Close sidebar" action="toggle-sidebar">
						<Button
							variant="ghost"
							size="icon"
							aria-label="Close sidebar"
							onClick={toggle}
							className="lh-no-drag"
						>
							<PanelLeftCloseIcon className="size-4" />
						</Button>
					</Hint>
				</div>

				<PluginSidebarActions>
					<button
						type="button"
						data-testid="new-session"
						title="Teaching"
						onClick={() => void newSession()}
						className="flex min-w-0 w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-xs uppercase tracking-wider text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
					>
						<PlusIcon className="size-3 shrink-0" />
						<span className="min-w-0 truncate">Teaching</span>
						<span className="sr-only">create a new teaching session</span>
					</button>
					<button
						type="button"
						data-testid="new-session-practice"
						title="Practice"
						onClick={() => router.push("/chat/new?mode=practice")}
						className="flex min-w-0 w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-xs uppercase tracking-wider text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
					>
						<DumbbellIcon className="size-3 shrink-0" />
						<span className="min-w-0 truncate">Practice</span>
						<span className="sr-only">create a new practice session</span>
					</button>
				</PluginSidebarActions>

				<div className="mx-3 mb-2 flex items-center gap-2">
					<span className="text-xs uppercase tracking-widest text-muted-foreground">Sessions</span>
					<Hint label="Search sessions" action="sessions-search" side="bottom">
					<span className="relative flex-1">
						<Input
							ref={searchRef}
							data-testid="session-search"
							value={query}
							onChange={(e) => {
								setQuery(e.target.value);
								setKbdIndex(null);
							}}
							onKeyDown={(e) => {
								const walked = kbdId === null ? null : listRef.current?.querySelector<HTMLElement>(`[data-testid="session-rows"] [data-session-id="${kbdId}"]`) ?? null;
								if (tabIntoList(e, listRef.current, walked, footerRef.current)) { setKbdIndex(null); return; }
								if (e.key === "Escape") {
									if (!interactions.isElementEligible(e.currentTarget)) return;
									interactions.claimEscape(e);
									e.stopPropagation();
									e.currentTarget.blur();
									return;
								}
								if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
								const n = shown?.length ?? 0;
								if (n === 0) return;
								if (e.key === "ArrowDown" || e.key === "ArrowUp") {
									e.preventDefault();
									const dir = e.key === "ArrowDown" ? 1 : -1;
									setKbdIndex((i) =>
										i === null || i >= n ? (dir === 1 ? 0 : n - 1) : (i + dir + n) % n,
										);
									return;
								}
								if (e.key === "Enter") {
									const target = shown![kbdIndex !== null && kbdIndex < n ? kbdIndex : 0];
									if (!target) return;
									e.preventDefault();
									router.push(`/chat/${target.id}`);
									setKbdIndex(null);
									e.currentTarget.blur();
								}
							}}
							placeholder="Search…"
							aria-label="Search sessions"
							className="h-6 rounded-sm border-border bg-background pl-6 text-xs placeholder:text-muted-foreground/60"
						/>
						<SearchIcon className="pointer-events-none absolute left-1.5 top-1/2 size-3 -translate-y-1/2 text-muted-foreground/70" />
					</span>
					</Hint>
					{organization && (
						<Hint label="Add folder" side="bottom">
							<button
								type="button"
								aria-label="Add folder"
								data-testid="sidebar-add-folder"
								onClick={() => setCreatingFolder({ parentId: null })}
								className="flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
							>
								<FolderPlusIcon className="size-3.5" />
							</button>
						</Hint>
					)}
				</div>

				<div data-testid="session-kind-filter-band" className="pb-2">
				<div className="mx-3 flex items-center gap-0.5 rounded-md border border-border/60 bg-background p-0.5" data-testid="session-kind-filter">
					{(["teach", "practice", "all"] as const).map((f) => (
						<button
							key={f}
							type="button"
							data-testid={`kind-filter-${f}`}
							onClick={() => setFilter(f)}
							className={cn(
								"flex-1 rounded-sm px-2 py-1 text-[11px] uppercase tracking-wider transition-colors",
								kindFilter === f
									? "bg-accent text-foreground"
									: "text-muted-foreground hover:text-foreground",
							)}
						>
							{f === "teach" ? "Teaching" : f === "all" ? "All" : "Practice"}
						</button>
					))}
				</div>
				</div>

				{folderFailure && (
					<div role="alert" data-testid="sidebar-folder-error" className="mx-3 mt-2 flex items-start gap-2 text-xs text-error">
						<span className="min-w-0 flex-1">{folderFailure}</span>
						<button type="button" onClick={clearFolderFailure} className="shrink-0 text-muted-foreground hover:text-foreground">Dismiss</button>
					</div>
				)}

				<OverlayScrollArea scrollRef={listRef} data-testid="session-list" className="flex flex-col" {...folderDrop.containerProps}>
					{(creatingFolder?.parentId === null || (rows !== null && rows.length > 0)) && (
						<div data-testid="session-rows" onKeyDown={(e) => { if (!tabThroughList(e, e.currentTarget, searchRef.current, footerStops(footerRef.current)[0])) keepRowKeys(e); }}>
							{creatingFolder?.parentId === null && (
								<NewFolderRow depth={0} compact={compactSessionList} onDone={() => setCreatingFolder(null)}
									onCreate={(name) => changeFolders({ action: "create-folder", name, parentId: null })} />
							)}
							{renderTree(tree ?? [], 0)}
						</div>
					)}
					{rows === null ? (
						<div className="px-4 py-4 text-xs text-muted-foreground">Loading…</div>
					) : rows.length === 0 && (
						<div className="px-4 py-4 text-xs text-muted-foreground">
							{query.trim() ? "No sessions match." : "No sessions yet."}
						</div>
					)}
					{organization && (
						<SidebarRootDrop active={folderDrop.dropTarget === null} dropProps={folderDrop.dropProps(null)} />
					)}
				</OverlayScrollArea>

					<ActivitySection />

					<div ref={footerRef} data-testid="sidebar-footer" onKeyDown={(e) => { if (!tabThroughFooter(e, e.currentTarget, listRef.current, searchRef.current)) keepFooterKeys(e); }} className="flex items-center justify-between gap-2 px-3 pb-3 pt-1">
						<Hint label="Settings" action="open-settings" side="right">
							<button
								type="button"
								onClick={() => openSettings()}
								data-testid="settings-entry"
								className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs uppercase tracking-wider text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
							>
								<SettingsIcon className="size-3" />
								Settings
							</button>
						</Hint>
						{/* The update pill (docs/specs/t3-style-updates.md): only
						    when an update or a rollback notice needs a click. */}
						<SidebarUpdatePill />
					</div>
				</div>

				{ctxChatId !== null && (
					<MenuShell onClose={() => { closeMenuToRow("session-context-menu", ctxAnchorRef.current, () => setCtxChatId(null)); return "closed"; }}
						anchorRef={ctxAnchorRef}
						testid="session-context-menu"
						preferredSide="down"
						menuClass="flex w-52 flex-col gap-0.5 rounded-xl border bg-card p-2 text-xs shadow-xl"
					>
						<button
							type="button"
							data-testid="ctx-rename"
							onClick={() => {
								const id = ctxChatId;
								closeSessionMenu(() => setRenamingId(id));
							}}
							className="flex items-center rounded-lg px-2.5 py-1.5 text-left text-foreground transition-colors hover:bg-accent"
						>
							Rename
						</button>
						<button
							type="button"
							data-testid="ctx-export-md"
							onClick={() => {
								const chatId = ctxChatId;
								closeSessionMenu();
								const a = document.createElement("a");
								a.href = `/api/chats/${chatId}/markdown`;
								a.download = "";
								document.body.appendChild(a);
								a.click();
								a.remove();
							}}
							className="flex items-center rounded-lg px-2.5 py-1.5 text-left text-foreground transition-colors hover:bg-accent"
						>
							Export as Markdown…
						</button>
						<button
							type="button"
							data-testid="ctx-delete"
							onClick={() => {
								const target = chats?.find((c) => c.id === ctxChatId);
								const row = ctxAnchorRef.current;
								closeSessionMenu(() => {
									if (row) { row.focus({ preventScroll: true }); deleteHandoff.arm(row); }
									deleteOpenerRef.current = row;
									if (target) setDeleting(target);
								});
							}}
							className="flex items-center rounded-lg px-2.5 py-1.5 text-left text-muted-foreground/80 transition-colors hover:bg-accent hover:text-foreground"
						>
							Delete…
						</button>
						<div className="my-0.5 border-t border-border/60" aria-hidden="true" />
						<CoverageMenuBlock chatId={ctxChatId} />
					</MenuShell>
				)}

				{ctxFolderId !== null && (
					<MenuShell onClose={() => { closeMenuToRow("folder-context-menu", folderAnchorRef.current, () => setCtxFolderId(null)); return "closed"; }}
						anchorRef={folderAnchorRef}
						testid="folder-context-menu"
						preferredSide="down"
						menuClass="flex w-52 flex-col gap-0.5 rounded-xl border bg-card p-2 text-xs shadow-xl"
					>
						<button
							type="button"
							data-testid="folder-ctx-rename"
							onClick={() => {
								const id = ctxFolderId;
								closeFolderMenu(() => setRenamingFolderId(id));
							}}
							className="flex items-center rounded-lg px-2.5 py-1.5 text-left text-foreground transition-colors hover:bg-accent"
						>
							Rename
						</button>
						<button
							type="button"
							data-testid="folder-ctx-new-subfolder"
							onClick={() => {
								const id = ctxFolderId;
								closeFolderMenu();
								if (searching) setSearchFolds((previous) => ({ query, ids: new Set([...(previous.query === query ? previous.ids : [])].filter((f) => f !== id)) }));
								else setFolderOpen(id, true);
								setCreatingFolder({ parentId: id });
							}}
							className="flex items-center rounded-lg px-2.5 py-1.5 text-left text-foreground transition-colors hover:bg-accent"
						>
							New subfolder
						</button>
						<button
							type="button"
							data-testid="folder-ctx-delete"
							onClick={() => deleteFolder(ctxFolderId)}
							className="flex items-center rounded-lg px-2.5 py-1.5 text-left text-muted-foreground/80 transition-colors hover:bg-accent hover:text-foreground"
						>
							Delete
						</button>
					</MenuShell>
				)}

				<DeleteSessionDialog
					chat={deleting}
					onClose={() => { deleteHandoff.cancel(); releaseRowAfterPointerClose(deleteOpenerRef.current); setDeleting(null); }}
					onDeleted={onDeleted}
				/>
				<DeleteFolderDialog
					folder={deletingFolder}
					onClose={() => { deleteHandoff.cancel(); releaseRowAfterPointerClose(folderDeleteOpenerRef.current); setDeletingFolder(null); }}
					onStale={(message) => {
						deleteHandoff.cancel();
						releaseRowAfterPointerClose(folderDeleteOpenerRef.current);
						setDeletingFolder(null);
						reportFolderFailure(message);
					}}
					onDeleted={onFolderDeleted}
					onPartlyDeleted={dropDeletedChats}
				/>
			</aside>
	);
}

export function AppShell({ children }: { children: React.ReactNode }) {
	const [contentRoot, setContentRoot] = useState<HTMLElement | null>(null);
	const pathname = usePathname();
	const [deletedViewedId, setDeletedViewedId] = useState<string | null>(null);
	const showRoute = deletedViewedId === null || pathname !== `/chat/${deletedViewedId}`;
	useEffect(() => {
		if (deletedViewedId !== null && pathname !== `/chat/${deletedViewedId}`) setDeletedViewedId(null);
	}, [deletedViewedId, pathname]);
	return (
		<HostRouteLifetimeProvider pathname={pathname}>
		<HostContentRootContext.Provider value={contentRoot}>
			<InteractionLayersProvider><SettingsDialogProvider>
				<SessionsSidebar onViewedSessionDeleted={setDeletedViewedId} />
				<FilePathDropZone className="relative isolate min-w-0 flex-1" onContentRoot={setContentRoot}>{showRoute ? children : null}</FilePathDropZone>
				<KeyboardShortcuts />
				<PluginWidgets />
				{/* The one-time "What's new in X" popup after an update
				    (docs/specs/t3-style-updates.md, section 6). */}
				<WhatsNewDialog />
				<UpdateLaunchNotice />
				<Toaster />
				<StartupMessage />
			</SettingsDialogProvider></InteractionLayersProvider>
		</HostContentRootContext.Provider>
		</HostRouteLifetimeProvider>
	);
}
