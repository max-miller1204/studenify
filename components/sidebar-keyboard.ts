/**
 * Keyboard focus through the sidebar's session list (issue #302), after T3
 * Code's sidebar (pingdotgg/t3code, MIT,
 * apps/web/src/components/sidebar/SidebarThreadRow.tsx at f9b19a7f): every row
 * is its own focus stop (a button with a visible focus ring), reached in
 * document order with Tab and Shift+Tab, opened with Enter or Space, and its
 * context menu opens from the keyboard (the Menu key or Shift+F10).
 *
 * LearnHarness has no native Tab (docs/keyboard.md: Tab cycles text fields,
 * Shift+Tab the thinking level; interaction-layers.tsx prevents the browser's
 * default), so the list moves focus itself, as the update pill's notes do
 * (sidebar-update-pill.tsx): Tab from the sessions search enters the first
 * row (or the row the search's ↑/↓ walked to), Tab and Shift+Tab walk the
 * rows, Shift+Tab on the first row returns to the search, and Tab on the last
 * row enters the footer. The list's Tab and Shift+Tab, and plain
 * Enter, Space and arrows on a row, don't reach the app's shortcuts or an
 * open question dock. A Tab an open plugin question dock already claimed, or
 * one typed during IME composition, stays the dock's (keyboard-shortcuts.tsx
 * skips those too).
 */
import { composingQuestionKey, pluginQuestionKeySuppressed } from "./plugin-question-keys.ts";
import { buttonKeepsNativeEnter, setPointerFocusedSidebarControl } from "./enter-submits";

export const SIDEBAR_STOP = "data-sidebar-stop";
export const sidebarStopProps = { [SIDEBAR_STOP]: "" } as const;

type Keyish = { key: string; shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean };
type Native = { isComposing?: boolean; keyCode?: number; nativeEvent?: { isComposing?: boolean; keyCode?: number } };

const notOurs = (event: object): boolean =>
	pluginQuestionKeySuppressed(event) || composingQuestionKey(event as Native);

export const isMenuKey = (event: Keyish): boolean =>
	!notOurs(event) && !event.altKey && !event.ctrlKey && !event.metaKey && (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10"));

export function sidebarStops(list: Element | null): HTMLElement[] {
	if (!list) return [];
	return Array.from(list.querySelectorAll<HTMLElement>(`[${SIDEBAR_STOP}]`)).filter((stop) =>
		!(stop as HTMLButtonElement).disabled && !stop.closest("[hidden], [aria-hidden='true']"));
}

type TabEvent = Keyish & { target: EventTarget | null; preventDefault(): void; stopPropagation(): void; nativeEvent?: { stopImmediatePropagation?(): void } };

function stopHere(event: TabEvent): void {
	event.stopPropagation();
	event.nativeEvent?.stopImmediatePropagation?.();
}

const plainTab = (event: Keyish) => event.key === "Tab" && !event.altKey && !event.ctrlKey && !event.metaKey;
const PRESS_KEYS = new Set(["Enter", " "]);
const ARROW_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

export function tabIntoList(event: TabEvent, list: Element | null, walked: HTMLElement | null = null, footer: Element | null = null): boolean {
	if (notOurs(event) || !plainTab(event) || event.shiftKey) return false;
	const stops = sidebarStops(list);
	const next = (walked && stops.includes(walked) ? walked : stops[0]) ?? footerStops(footer)[0];
	if (!next) return false;
	event.preventDefault();
	stopHere(event);
	next.focus();
	return true;
}

export function tabThroughList(event: TabEvent, list: Element | null, search: HTMLElement | null, footer: HTMLElement | null = null): boolean {
	if (notOurs(event) || !plainTab(event)) return false;
	const stops = sidebarStops(list);
	const at = stops.indexOf(event.target as HTMLElement);
	if (at < 0) return false;
	const next = event.shiftKey ? (at > 0 ? stops[at - 1] : search) : stops[at + 1] ?? footer;
	if (!next) return false;
	event.preventDefault();
	stopHere(event);
	next.focus();
	return true;
}

/** Footer order follows T3: Settings, then update.
 * https://github.com/pingdotgg/t3code/blob/df09ced7688dec80a9c66c80181144cfb50f62ce/apps/web/src/components/sidebar/SidebarChrome.tsx#L270-L311 */
export function footerStops(footer: Element | null): HTMLElement[] {
	if (!footer) return [];
	return Array.from(footer.querySelectorAll<HTMLElement>('[data-testid="settings-entry"], [data-testid="update-pill"], [data-testid="update-capsule-button"], [data-testid="update-capsule-action"]'))
		.filter((el) => !el.closest('[hidden], [aria-hidden="true"], [inert]') && !(el as HTMLButtonElement).disabled && (typeof el.checkVisibility !== 'function' || el.checkVisibility()));
}

export function tabThroughFooter(event: TabEvent, footer: Element, list: Element | null, search: HTMLElement | null = null): boolean {
	if (notOurs(event) || !plainTab(event)) return false;
	const stops = footerStops(footer);
	const at = stops.indexOf(event.target as HTMLElement);
	if (at < 0) return false;
	const next = event.shiftKey ? (at ? stops[at - 1] : sidebarStops(list).at(-1) ?? search) : stops[at + 1];
	if (!next) return false;
	event.preventDefault();
	stopHere(event);
	next.focus();
	return true;
}

export function keepFooterKeys(event: TabEvent): void {
	if (notOurs(event) || event.altKey || event.ctrlKey || event.metaKey) return;
	const target = event.target as HTMLElement | null;
	if (!target || !footerKeepsNativeEnter(target)) return;
	if (PRESS_KEYS.has(event.key) || (!event.shiftKey && ARROW_KEYS.has(event.key))) stopHere(event);
}

export function keepRowKeys(event: TabEvent): boolean {
	if (notOurs(event) || event.altKey || event.ctrlKey || event.metaKey) return false;
	if (!PRESS_KEYS.has(event.key) && (event.shiftKey || !ARROW_KEYS.has(event.key))) return false;
	const target = event.target as Element | null;
	if (!target?.hasAttribute?.(SIDEBAR_STOP)) return false;
	stopHere(event);
	return true;
}

export function swallowNextContextMenu(target: EventTarget = document, { afterKeyUpMs = 100, maxMs = 1000 } = {}): void {
	let done = false;
	const stop = () => {
		if (done) return;
		done = true;
		target.removeEventListener("contextmenu", cancel, true);
		target.removeEventListener("keyup", onKeyUp, true);
		target.removeEventListener("pointerdown", onPointerDown, true);
		clearTimeout(cap);
	};
	const cancel = (event: Event) => { event.preventDefault(); event.stopImmediatePropagation(); stop(); };
	const onKeyUp = (event: Event) => {
		const key = (event as KeyboardEvent).key;
		if (key === "ContextMenu" || key === "F10") setTimeout(stop, afterKeyUpMs);
	};
	const onPointerDown = (event: Event) => {
		const pointer = event as PointerEvent;
		if (pointer.button === 2 || pointer.ctrlKey) stop();
	};
	const cap = setTimeout(stop, maxMs);
	target.addEventListener("contextmenu", cancel, true);
	target.addEventListener("keyup", onKeyUp, true);
	target.addEventListener("pointerdown", onPointerDown, true);
}

const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta"]);
let lastInput: "keyboard" | "pointer" | null = null;
let pointerFocused: EventTarget | null = null;

export function trackInputModality(target: EventTarget = window): () => void {
	const onKey = (event: Event) => { if (!MODIFIER_KEYS.has((event as KeyboardEvent).key)) lastInput = "keyboard"; };
	const onPointer = (event: Event) => { lastInput = "pointer"; pointerFocused = (event.target as Element | null)?.closest?.("button, a") ?? event.target; setPointerFocusedSidebarControl(pointerFocused); };
	const onFocus = (event: Event) => { pointerFocused = lastInput === "pointer" ? event.target : null; setPointerFocusedSidebarControl(pointerFocused); };
	target.addEventListener("keydown", onKey, true);
	target.addEventListener("pointerdown", onPointer, true);
	target.addEventListener("focusin", onFocus, true);
	return () => {
		target.removeEventListener("keydown", onKey, true);
		target.removeEventListener("pointerdown", onPointer, true);
		target.removeEventListener("focusin", onFocus, true);
	};
}

/** T3's final-focus rule (finalFocus by close type): a menu, field or dialog
 *  gives focus back to its row only when it closes from the keyboard. A
 *  pointer close leaves focus where the pointer put it, whatever opened it,
 *  so a click on the transcript never leaves a row focused for the next
 *  Enter. */
export const closedFromKeyboard = (): boolean => lastInput === "keyboard";

export function footerKeepsNativeEnter(target: HTMLElement): boolean {
	return target !== pointerFocused && buttonKeepsNativeEnter(target);
}

export const UPDATE_PORTALS = '[data-testid="update-capsule-details"], [data-testid="update-pill-notes"]';
export const CLOSE_UPDATE_POPOVERS = "lh:close-sidebar-update-popovers";

export function watchFooterFocus(footer: HTMLElement, doc: Document = document): () => void {
	let last: HTMLElement | null = null;
	const belongs = (target: Element | null) => !!target && (footer.contains(target) || !!target.closest(UPDATE_PORTALS));
	const onFocus = (event: Event) => {
		const target = event.target as HTMLElement;
		last = belongs(target) && lastInput !== "pointer" ? target : null;
	};
	const onPointer = () => { last = null; };
	const onFocusOut = (event: Event) => {
		const focus = event as FocusEvent;
		const leaving = last;
		if (!leaving || focus.target !== leaving || belongs(focus.relatedTarget as Element | null)) return;
		queueMicrotask(() => { if (last === leaving && leaving.isConnected) last = null; });
	};
	const reconcile = () => {
		if (footer.closest('[inert], [aria-hidden="true"]')) { last = null; return; }
		if (!last || lastInput === "pointer") return;
		const active = doc.activeElement;
		if (active && active !== doc.body && active !== last && active.isConnected) { last = null; return; }
		if (footerStops(footer).includes(last) || (last.isConnected && !!last.closest(UPDATE_PORTALS))) return;
		const stops = footerStops(footer);
		const replacement = stops.find((el) => el.matches('[data-testid="update-pill"], [data-testid="update-capsule-button"]')) ?? stops[0];
		last = null;
		replacement?.focus({ preventScroll: true });
	};
	const observer = new MutationObserver(reconcile);
	observer.observe(footer, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "hidden", "aria-hidden", "style", "disabled", "inert"] });
	const aside = footer.closest("aside");
	if (aside) observer.observe(aside, { attributes: true, attributeFilter: ["inert", "aria-hidden"] });
	const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(reconcile);
	resize?.observe(footer);
	doc.addEventListener("focusin", onFocus, true);
	doc.addEventListener("pointerdown", onPointer, true);
	doc.addEventListener("focusout", onFocusOut, true);
	doc.defaultView?.addEventListener("resize", reconcile);
	return () => { observer.disconnect(); resize?.disconnect(); doc.removeEventListener("focusin", onFocus, true); doc.removeEventListener("pointerdown", onPointer, true); doc.removeEventListener("focusout", onFocusOut, true); doc.defaultView?.removeEventListener("resize", reconcile); };
}

export function releaseRowAfterPointerClose(row: HTMLElement | null, doc: Document = document): void {
	if (!row || closedFromKeyboard()) return;
	const onFocus = (event: Event) => {
		end();
		if (event.target === row) row.blur();
	};
	const end = () => {
		clearTimeout(cap);
		doc.removeEventListener("focusin", onFocus, true);
		doc.removeEventListener("keydown", end, true);
		doc.removeEventListener("pointerdown", end, true);
	};
	const cap = setTimeout(end, 1000);
	doc.addEventListener("focusin", onFocus, true);
	doc.addEventListener("keydown", end, true);
	doc.addEventListener("pointerdown", end, true);
}

/** Close a row's context menu. When focus was in it and it is closing from
 *  the keyboard (closedFromKeyboard), focus goes back to the row, as T3's
 *  context menus give it back. MenuShell popups leave focus return to their
 *  owner (docs/dialog-overlay-contract.md). Focus that went somewhere real
 *  meanwhile stays: Rename's field, a new subfolder's field. */
export function closeMenuToRow(menuTestid: string, row: HTMLElement | null, close: () => void): void {
	const menu = document.querySelector(`[data-testid="${menuTestid}"]`);
	const focusInMenu = !!menu && menu.contains(document.activeElement);
	close();
	if (!focusInMenu || !row || !closedFromKeyboard()) return;
	setTimeout(() => {
		const now = document.activeElement;
		if ((!now || now === document.body || !now.isConnected) && row.isConnected) row.focus({ preventScroll: true });
	}, 0);
}

export function focusWhenLost(selector: string): void {
	if (!closedFromKeyboard()) return;
	setTimeout(() => {
		const now = document.activeElement;
		if (now && now !== document.body && now.isConnected) return;
		document.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
	}, 0);
}

const stopKey = (el: Element) => el.getAttribute("data-session-id") ?? el.getAttribute("data-testid") ?? "";
const focusIsSomewhere = () => {
	const now = document.activeElement;
	return !!now && now !== document.body && now.isConnected;
};

function nearestStop(stops: HTMLElement[], keys: string[], at: number): HTMLElement | undefined {
	const byKey = new Map(stops.map((stop) => [stopKey(stop), stop]));
	for (let i = at + 1; i < keys.length; i++) { const stop = byKey.get(keys[i]!); if (stop) return stop; }
	for (let i = at - 1; i >= 0; i--) { const stop = byKey.get(keys[i]!); if (stop) return stop; }
	return undefined;
}

export function createNeighborHandoff(getList: () => Element | null) {
	let pending: { key: string; keys: string[]; at: number } | null = null;
	return {
		arm(row: Element | null) {
			const stops = sidebarStops(getList());
			const at = row ? stops.indexOf(row as HTMLElement) : -1;
			pending = at < 0 ? null : { key: stopKey(row!), keys: stops.map(stopKey), at };
		},
		cancel() { pending = null; },
		afterRender() {
			if (!pending) return;
			const stops = sidebarStops(getList());
			if (stops.some((stop) => stopKey(stop) === pending!.key)) return;
			const { keys, at } = pending;
			pending = null;
			if (focusIsSomewhere() || !closedFromKeyboard()) return;
			nearestStop(stops, keys, at)?.focus({ preventScroll: true });
		},
	};
}

export function createRowFocusKeeper(getList: () => Element | null) {
	let last: { key: string; index: number } | null = null;
	let pointerSinceFocus = false;
	return {
		attach(doc: Document = document): () => void {
			const onFocusIn = (event: Event) => {
				const el = event.target as HTMLElement | null;
				const list = getList();
				if (el?.hasAttribute?.(SIDEBAR_STOP) && list?.contains(el) && lastInput !== "pointer") {
					last = { key: stopKey(el), index: sidebarStops(list).indexOf(el) };
					pointerSinceFocus = false;
				} else last = null;
			};
			const onPointerDown = () => { pointerSinceFocus = true; };
			doc.addEventListener("focusin", onFocusIn, true);
			doc.addEventListener("pointerdown", onPointerDown, true);
			return () => {
				doc.removeEventListener("focusin", onFocusIn, true);
				doc.removeEventListener("pointerdown", onPointerDown, true);
			};
		},
		afterRender(search: HTMLElement | null) {
			if (!last) return;
			const stops = sidebarStops(getList());
			if (focusIsSomewhere()) {
				const at = stops.indexOf(document.activeElement as HTMLElement);
				if (at >= 0 && stopKey(stops[at]!) === last.key) last.index = at;
				return;
			}
			if (pointerSinceFocus) { last = null; return; }
			const same = stops.find((stop) => stopKey(stop) === last!.key);
			const shownSearch = search?.isConnected && !search.closest("[hidden], [aria-hidden='true'], [inert]") ? search : null;
			const next = same ?? stops[last.index] ?? stops[last.index - 1] ?? shownSearch;
			if (next) next.focus({ preventScroll: true });
			else last = null;
		},
	};
}
