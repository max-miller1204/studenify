// Adapted from T3 Code (github.com/pingdotgg/t3code) at f9b19a7f. MIT License, Copyright (c) 2026 T3 Tools Inc. See THIRD_PARTY_NOTICES.md.
import { folderFilesAsAttachments, isAttachmentId } from "@/src/core";

export const ATTACHMENT_DRAFT_KEY_PREFIX = "lh:composer-attachments:v1:";
const PENDING_MS = 24 * 60 * 60_000;
const MAX_ROWS = 100;

export type StoredAttachment = { id: string; name: string; at: number } & (
	| { mimeType: string; size: number; files?: undefined }
	| { files: { path: string; mimeType: string; size: number }[] }
);

function storage(): Storage | null {
	try { return typeof window !== "undefined" && window.localStorage ? window.localStorage : null; } catch { return null; }
}

const isSize = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

function parseRow(value: unknown, now: number): StoredAttachment | undefined {
	if (!value || typeof value !== "object") return;
	const { id, name, at, mimeType, size, files } = value as Record<string, unknown>;
	if (!isAttachmentId(id) || typeof name !== "string" || !name || name.length > 255) return;
	if (typeof at !== "number" || !Number.isFinite(at) || at + PENDING_MS <= now) return;
	if (files === undefined) return typeof mimeType === "string" && isSize(size) ? { id, name, at, mimeType, size } : undefined;
	if (!Array.isArray(files) || !files.length || files.length > MAX_ROWS) return;
	const manifest: { path: string; mimeType: string; size: number }[] = [];
	for (const file of files) {
		if (!file || typeof file !== "object") return;
		const { path, mimeType: type, size: bytes } = file as Record<string, unknown>;
		if (typeof path !== "string" || typeof type !== "string" || !isSize(bytes)) return;
		manifest.push({ path, mimeType: type, size: bytes });
	}
	return { id, name, at, files: manifest };
}

function parseRows(raw: string | null, now: number): StoredAttachment[] {
	if (!raw) return [];
	let parsed: unknown;
	try { parsed = JSON.parse(raw); } catch { return []; }
	const rows = (parsed as { rows?: unknown } | null)?.rows;
	if (!Array.isArray(rows)) return [];
	const seen = new Set<string>();
	const good: StoredAttachment[] = [];
	for (const value of rows.slice(0, MAX_ROWS)) {
		const row = parseRow(value, now);
		if (row && !seen.has(row.id)) { seen.add(row.id); good.push(row); }
	}
	return good;
}

function read(store: Storage, chatId: string, now = Date.now()): StoredAttachment[] {
	return parseRows(store.getItem(ATTACHMENT_DRAFT_KEY_PREFIX + chatId), now);
}

function prune(store: Storage, now: number, except: string): void {
	const keys: string[] = [];
	for (let i = 0; i < store.length; i++) {
		const key = store.key(i);
		if (key?.startsWith(ATTACHMENT_DRAFT_KEY_PREFIX) && key !== except) keys.push(key);
	}
	for (const key of keys) if (!parseRows(store.getItem(key), now).length) store.removeItem(key);
}

const forgotten = new Set<string>();

export const isForgotten = (chatId: string): boolean => forgotten.has(chatId);

function change(chatId: string, apply: (rows: StoredAttachment[]) => StoredAttachment[]): void {
	const store = storage();
	if (!store || forgotten.has(chatId)) return;
	try {
		const now = Date.now();
		const rows = apply(read(store, chatId, now)).slice(0, MAX_ROWS);
		const key = ATTACHMENT_DRAFT_KEY_PREFIX + chatId;
		prune(store, now, key);
		if (rows.length) store.setItem(key, JSON.stringify({ rows }));
		else store.removeItem(key);
	} catch { }
}

export function readStoredAttachments(chatId: string): StoredAttachment[] {
	const store = storage();
	if (!store || forgotten.has(chatId)) return [];
	try { return read(store, chatId); } catch { return []; }
}

export function storeAttachment(chatId: string, row: StoredAttachment): void {
	change(chatId, rows => [...rows.filter(({ id }) => id !== row.id), row]);
}

const dropListeners = new Set<(chatId: string, ids: readonly string[]) => void>();

export function dropStoredAttachments(chatId: string, ids: readonly string[]): void {
	change(chatId, rows => rows.filter(({ id }) => !ids.includes(id)));
	for (const listener of [...dropListeners]) listener(chatId, ids);
}

export function onStoredAttachmentsDropped(listener: (chatId: string, ids: readonly string[]) => void): () => void {
	dropListeners.add(listener);
	return () => { dropListeners.delete(listener); };
}

export function forgetStoredAttachments(chatId: string): void {
	const ids = readStoredAttachments(chatId).map(({ id }) => id);
	forgotten.add(chatId);
	try { storage()?.removeItem(ATTACHMENT_DRAFT_KEY_PREFIX + chatId); } catch { }
	for (const listener of [...dropListeners]) listener(chatId, ids);
}

export const storedLimitInputs = (row: StoredAttachment) =>
	row.files ? folderFilesAsAttachments(row.files) : [{ name: row.name, mimeType: row.mimeType, size: row.size }];
