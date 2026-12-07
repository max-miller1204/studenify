"use client";

import { listenForDeletions } from "./session-deletion";
import { useEffect, useRef, useState } from "react";
import { FolderIcon, PaperclipIcon } from "lucide-react";
import { OPENING_DELETED, ATTACHMENT_FOLDERS, ATTACHMENT_STATUS, ATTACHMENT_UPLOADS, hasCapability, PROTOCOL_ROUTES, type AttachmentFolderGrantResponse, type AttachmentGrantResponse, type AttachmentSend, type AttachmentTarget, type ServerInfo } from "@/src/core";
import { attachmentLimitError, ATTACHMENT_UNAVAILABLE, folderFilesAsAttachments, folderLimitError, folderPathError, randomUuid, skippedFolderNotice } from "@/src/core";
import type { AttachmentReference } from "@/src/core";
import { dropStoredAttachments, isForgotten, onStoredAttachmentsDropped, readStoredAttachments, storeAttachment, storedLimitInputs, type StoredAttachment } from "@/lib/attachment-drafts";
import { droppedAttachments, folderFromFiles, type FolderPick, type PickedFolder } from "./attachment-folder";

export const ATTACHMENT_DROP_EVENT = "lh:attachment-drop";

interface DraftFile {
	key: string;
	name: string;
	file?: File;
	folder?: PickedFolder;
	stored?: StoredAttachment;
	check?: AbortController;
	grant?: { id: string; deadline: number; uploadUrl?: string };
	uploads: Set<XMLHttpRequest>;
	work?: Promise<void>;
	progress: number;
	ready: boolean;
	error?: string;
}

const FOLDER_UPLOADS_AT_ONCE = 3;

function folderManifest(folder: PickedFolder) {
	return folder.files.map(({ file, path }) => ({ path, mimeType: file.type, size: file.size }));
}

function limitInputs(rows: readonly DraftFile[]) {
	return rows.flatMap(row => row.folder
		? folderFilesAsAttachments(folderManifest(row.folder))
		: row.stored ? storedLimitInputs(row.stored)
		: [{ name: row.file!.name, mimeType: row.file!.type, size: row.file!.size }]);
}

export async function attachmentResponseError(response: Response): Promise<string> {
	const body = await response.text().catch(() => "");
	try {
		const error = JSON.parse(body)?.error;
		if (typeof error === "string" && error) return error;
	} catch { }
	return body || "The attachment operation failed. Try again.";
}

async function deleteGrant(id: string): Promise<void> {
	const response = await fetch(PROTOCOL_ROUTES.removeAttachment(id), { method: "DELETE" });
	if (!response.ok && response.status !== 404) throw new Error(await attachmentResponseError(response));
}

function releaseGrant(row: DraftFile): void {
	void (async () => {
		if (!row.stored) await row.work;
		if (row.grant) await deleteGrant(row.grant.id);
	})().catch(() => { });
}

function cancelRow(row: DraftFile): void {
	for (const upload of row.uploads) upload.abort();
	row.check?.abort();
	releaseGrant(row);
}

export const restoreTimeouts = { info: 5000, check: 5000 };

function within(signal: AbortSignal, ms: number) {
	const controller = new AbortController();
	const abort = () => controller.abort();
	if (signal.aborted) abort();
	signal.addEventListener("abort", abort);
	const timer = setTimeout(abort, ms);
	return { signal: controller.signal, stop: () => { clearTimeout(timer); signal.removeEventListener("abort", abort); } };
}

const folderCount = (row: DraftFile): number | undefined => row.folder?.files.length ?? row.stored?.files?.length;

function putBytes(row: DraftFile, file: File, url: string, progress: (loaded: number) => void): Promise<void> {
	return new Promise((resolve, reject) => {
		const upload = new XMLHttpRequest();
		row.uploads.add(upload);
		const settle = () => { row.uploads.delete(upload); };
		upload.open("PUT", url);
		upload.upload.onprogress = event => { progress(event.lengthComputable ? event.loaded : 0); };
		upload.onload = () => {
			settle();
			if (upload.status === 204) { resolve(); return; }
			let message = "Upload failed. Try again.";
			let code: string | undefined;
			try { const body = JSON.parse(upload.responseText); message = body.error || message; code = body.code; } catch { }
			reject(new RequestError(upload.status, message, code));
		};
		upload.onerror = upload.onabort = () => { settle(); reject(new Error("Upload interrupted. Try again.")); };
		upload.send(file);
	});
}

class RequestError extends Error {
	constructor(public status: number, message: string, public code?: string) { super(message); }
}

export function localDeadline(expiresAt: number, serverDate: string | null, now = Date.now()): number {
	const server = Date.parse(serverDate ?? "");
	return expiresAt - 1000 + (Number.isFinite(server) ? now - server : 0);
}

async function postGrant<T extends { expiresAt: number }>(url: string, body?: unknown): Promise<T & { deadline: number }> {
	const response = await fetch(url, body === undefined ? { method: "POST" } : {
		method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
	});
	if (!response.ok) {
		const body = await response.clone().json().catch(() => null);
		throw new RequestError(response.status, await attachmentResponseError(response), body?.code);
	}
	const grant = await response.json() as T;
	return { ...grant, deadline: localDeadline(grant.expiresAt, response.headers.get("date")) };
}

export function useAttachmentDraft(chatId?: string) {
	useEffect(() => { listenForDeletions(); }, []);
	const [info, setInfo] = useState<ServerInfo>();
	const [infoDone, setInfoDone] = useState(false);
	const [infoFailed, setInfoFailed] = useState(false);
	const enabled = !!info && hasCapability(info, ATTACHMENT_UPLOADS);
	const folders = !!info && hasCapability(info, ATTACHMENT_FOLDERS);
	const statusChecks = !!info && hasCapability(info, ATTACHMENT_STATUS);
	const [validation, setValidation] = useState<string>();
	const [, redraw] = useState(0);
	const files = useRef<DraftFile[]>([]);
	const openingDraft = useRef<string>(null);
	const resettingOpening = useRef(false);
	const generation = useRef(0);
	const lastSend = useRef<{ identity: string; id: string }>(null);
	const changed = () => redraw(n => n + 1);
	const restoreSettled = useRef(false);
	const restoreWaiters = useRef<(() => void)[]>([]);
	const wakeRestoreWaiters = () => { for (const wake of restoreWaiters.current.splice(0)) wake(); };
	const settleRestore = () => { restoreSettled.current = true; wakeRestoreWaiters(); };
	const restoring = () => !restoreSettled.current && !!chatId && readStoredAttachments(chatId).length > 0;
	useEffect(() => {
		let unmounted = false;
		const controller = new AbortController();
		if (window.lh?.getPathForFile) setInfoDone(true);
		else {
			const bound = within(controller.signal, restoreTimeouts.info);
			void fetch(PROTOCOL_ROUTES.serverInfo, { signal: bound.signal })
				.then(async response => response.ok ? response.json() as Promise<ServerInfo> : undefined)
				.then(next => { if (next && Array.isArray(next.capabilities)) setInfo(next); else setInfoFailed(true); })
				.catch(() => { if (!unmounted) setInfoFailed(true); })
				.finally(() => { bound.stop(); if (!unmounted) setInfoDone(true); });
		}
		const releaseUnfinished = () => {
			for (const row of files.current) {
				if (!row.ready && row.grant) void fetch(PROTOCOL_ROUTES.removeAttachment(row.grant.id), { method: "DELETE", keepalive: true }).catch(() => {});
			}
		};
		window.addEventListener("pagehide", releaseUnfinished);
		return () => {
			window.removeEventListener("pagehide", releaseUnfinished);
			unmounted = true;
			controller.abort();
			wakeRestoreWaiters();
			const leaving = files.current.filter(row => !row.ready);
			files.current = files.current.filter(row => row.ready);
			for (const row of leaving) cancelRow(row);
		};
	}, []);

	const target = (): AttachmentTarget => chatId ? { chatId } : { draftId: openingDraft.current ??= randomUuid() };
	const live = (row: DraftFile) => files.current.includes(row);
	const keep = (row: DraftFile) => {
		if (!chatId || !row.grant) return;
		if (isForgotten(chatId)) {
			files.current = files.current.filter(file => file !== row);
			releaseGrant(row);
			return;
		}
		const base = { id: row.grant.id, name: row.name, at: Date.now() };
		storeAttachment(chatId, row.folder ? { ...base, files: folderManifest(row.folder) } : { ...base, mimeType: row.file!.type, size: row.file!.size });
	};
	const uploadFile = async (row: DraftFile, version: number, retried = false): Promise<boolean | undefined> => {
		if (!row.grant?.uploadUrl || row.grant.deadline <= Date.now()) {
			if (row.grant) {
				await deleteGrant(row.grant.id);
				row.grant = undefined;
			}
			if (!live(row)) return;
			row.grant = await postGrant<AttachmentGrantResponse>(PROTOCOL_ROUTES.attachments, {
				...target(), name: row.file!.name, mimeType: row.file!.type, size: row.file!.size,
			});
		}
		if (!live(row) || generation.current !== version) return;
		try {
			await putBytes(row, row.file!, row.grant.uploadUrl!, loaded => {
				row.progress = row.file!.size ? Math.round(loaded * 100 / row.file!.size) : 0;
				changed();
			});
		} catch (error) {
			if (chatId || retried || !(error instanceof RequestError) || error.status !== 404 || error.code === OPENING_DELETED || generation.current !== version) throw error;
			row.grant = undefined;
			return uploadFile(row, version, true);
		}
		return true;
	};
	const uploadFolder = async (row: DraftFile, version: number) => {
		const folder = row.folder!;
		const total = folder.files.reduce((sum, { file }) => sum + file.size, 0);
		const byPath = new Map(folder.files.map(({ file, path }) => [path, file]));
		let retriedMissing = false;
		for (let round = 0; round <= folder.files.length + 1; round++) {
			if (!live(row) || generation.current !== version) return;
			let grants: (AttachmentFolderGrantResponse & { deadline: number }) | undefined;
			if (row.grant) {
				try { grants = await postGrant<AttachmentFolderGrantResponse>(PROTOCOL_ROUTES.renewAttachmentFolder(row.grant.id)); }
				catch (error) {
					if (!(error instanceof RequestError && error.status === 404 && error.code !== OPENING_DELETED)) throw error;
					row.grant = undefined;
					continue;
				}
			} else {
				grants = await postGrant<AttachmentFolderGrantResponse>(PROTOCOL_ROUTES.attachments, { ...target(), name: folder.name, files: folderManifest(folder) });
				row.grant = { id: grants.id, deadline: grants.deadline };
			}
			if (generation.current !== version) return;
			if (!grants.files.length) return true;
			const loaded = new Map<string, number>();
			const base = total - grants.files.reduce((sum, { path }) => sum + (byPath.get(path)?.size ?? 0), 0);
			const report = () => {
				row.progress = total ? Math.round((base + [...loaded.values()].reduce((sum, value) => sum + value, 0)) * 100 / total) : 0;
				changed();
			};
			const queue = [...grants.files];
			let failure: unknown;
			let finished = 0;
			await Promise.all(Array.from({ length: FOLDER_UPLOADS_AT_ONCE }, async () => {
				for (let next = queue.shift(); next && failure === undefined && live(row) && Date.now() < grants.deadline - 30_000; next = queue.shift()) {
					const file = byPath.get(next.path);
					if (!file) { failure = new Error("Upload failed. Try again."); return; }
					try {
						await putBytes(row, file, next.uploadUrl, value => { loaded.set(next!.path, value); report(); });
						loaded.set(next.path, file.size);
						finished++;
					} catch (error) { failure ??= error; }
				}
			}));
			if (failure !== undefined) {
				if (chatId || retriedMissing || !(failure instanceof RequestError) || failure.status !== 404 || failure.code === OPENING_DELETED || generation.current !== version) throw failure;
				retriedMissing = true;
				const grant = row.grant;
				row.grant = undefined;
				if (grant) void deleteGrant(grant.id).catch(() => {});
				continue;
			}
			if (!finished && live(row)) break;
		}
		throw new Error("Upload failed. Try again.");
	};
	const start = (row: DraftFile) => {
		if (row.work || !live(row) || resettingOpening.current) return;
		const version = generation.current;
		row.ready = false;
		row.error = undefined;
		row.progress = 0;
		row.work = (async () => {
			try {
				if (await (row.folder ? uploadFolder(row, version) : uploadFile(row, version)) && generation.current === version) {
					row.ready = true;
					if (live(row)) keep(row);
				}
			} catch (error) {
				if (!chatId && version === generation.current && error instanceof RequestError && error.code === OPENING_DELETED) resetOpening();
				else row.error = error instanceof Error ? error.message : "Upload failed. Try again.";
			} finally {
				row.work = undefined;
				changed();
			}
		})();
		changed();
	};
	const resetOpening = () => {
		if (chatId || resettingOpening.current) return;
		resettingOpening.current = true;
		generation.current++;
		openingDraft.current = randomUuid();
		lastSend.current = null;
		const selected = [...files.current];
		const pending = selected.map(row => {
			for (const upload of row.uploads) upload.abort();
			row.ready = false;
			row.error = undefined;
			return Promise.resolve(row.work).then(() => {
				const grant = row.grant;
				row.grant = undefined;
				if (grant) void deleteGrant(grant.id).catch(() => {});
			});
		});
		changed();
		void Promise.all(pending).then(() => {
			resettingOpening.current = false;
			for (const row of files.current) if (live(row)) start(row);
		});
	};
	const add = (rows: DraftFile[]) => {
		files.current = [...files.current, ...rows];
		for (const row of rows) start(row);
	};
	const addFiles = (selected: File[]): string | undefined => {
		const error = attachmentLimitError([...limitInputs(files.current), ...selected.map(file => ({ name: file.name, mimeType: file.type, size: file.size }))]);
		if (!error) add(selected.map(file => ({ key: randomUuid(), name: file.name, file, uploads: new Set(), ready: false, progress: 0 })));
		return error;
	};
	const addFolder = (pick: FolderPick): string | undefined => {
		if ("error" in pick) return pick.error;
		const manifest = folderManifest(pick);
		const error = folderPathError(pick.name, manifest) ?? folderLimitError(pick.name, manifest) ??
			attachmentLimitError([...limitInputs(files.current), ...folderFilesAsAttachments(manifest)]);
		if (!error) add([{ key: randomUuid(), name: pick.name, folder: pick, uploads: new Set(), ready: false, progress: 0 }]);
		return error;
	};
	const select = (selected: File[]) => { setValidation(addFiles(selected)); };
	const selectFolder = (selected: File[]) => { if (selected.length) setValidation(addFolder(folderFromFiles(selected))); };
	const drop = async (entries: readonly FileSystemEntry[], plain: readonly File[]) => {
		let dropped: Awaited<ReturnType<typeof droppedAttachments>>;
		try { dropped = await droppedAttachments(entries); }
		catch { setValidation("Upload failed. Try again."); return; }
		const loose = [...dropped.files, ...plain];
		const errors = [loose.length ? addFiles(loose) : undefined, ...dropped.folders.map(addFolder)].filter(error => error !== undefined);
		setValidation(errors.length ? errors.join("\n") : undefined);
	};
	const remove = (row: DraftFile) => {
		files.current = files.current.filter(file => file !== row);
		if (chatId && row.grant) dropStoredAttachments(chatId, [row.grant.id]);
		cancelRow(row);
		setValidation(undefined);
		changed();
	};
	const prepare = async (identity: string, onUnavailable?: () => void, selected: DraftFile[] = files.current): Promise<AttachmentSend | null> => {
		await Promise.all(selected.map(row => row.work));
		if (resettingOpening.current || files.current !== selected || selected.some(row => !row.ready || !row.grant)) {
			onUnavailable?.();
			return null;
		}
		const attachmentUploadIds = selected.map(row => row.grant!.id);
		const key = JSON.stringify([identity, attachmentUploadIds]);
		if (lastSend.current?.identity !== key) lastSend.current = { identity: key, id: randomUuid() };
		return { attachmentUploadIds, sendId: lastSend.current.id };
	};
	const accept = (send: AttachmentSend) => {
		files.current = files.current.filter(row => !row.grant || !send.attachmentUploadIds.includes(row.grant.id));
		if (chatId) dropStoredAttachments(chatId, send.attachmentUploadIds);
		else { openingDraft.current = null; lastSend.current = null; }
		setValidation(undefined);
		changed();
	};
	const restorable = enabled && statusChecks;
	useEffect(() => {
		if (!chatId || !infoDone) return;
		if (!restorable && !infoFailed) { settleRestore(); return; }
		const restored = readStoredAttachments(chatId)
			.filter(stored => !files.current.some(row => row.grant?.id === stored.id))
			.map((stored): DraftFile => ({ key: randomUuid(), name: stored.name, stored, grant: { id: stored.id, deadline: 0 }, uploads: new Set(), ready: true, progress: 100 }));
		files.current = [...files.current, ...restored];
		for (const row of restored) {
			if (!restorable) continue;
			const own = row.check = new AbortController();
			const bound = within(own.signal, restoreTimeouts.check);
			row.work = (async () => {
				try {
					const response = await fetch(PROTOCOL_ROUTES.attachmentStatus(row.grant!.id, chatId), { signal: bound.signal });
					if (response.status !== 404 || !live(row)) return;
					files.current = files.current.filter(file => file !== row);
					dropStoredAttachments(chatId, [row.grant!.id]);
				} catch { }
				finally { bound.stop(); row.work = undefined; row.check = undefined; changed(); }
			})();
		}
		if (restored.length) changed();
		settleRestore();
		return () => { for (const row of restored) row.check?.abort(); };
	}, [chatId, restorable, infoDone, infoFailed]);
	useEffect(() => onStoredAttachmentsDropped((id, ids) => {
		if (id !== chatId || !files.current.some(row => row.grant && ids.includes(row.grant.id))) return;
		files.current = files.current.filter(row => !row.grant || !ids.includes(row.grant.id));
		changed();
	}), [chatId]);
	return {
		enabled, folders: enabled && folders, files: files.current, validation, getDraftId: () => openingDraft.current ??= randomUuid(),
		select, selectFolder, drop, remove, retry: start, prepare, accept, resetOpening,
		current: () => files.current,
		restoring,
		restored: (): Promise<void> => restoring() ? new Promise<void>(resolve => { restoreWaiters.current.push(resolve); }) : Promise.resolve(),
	};
}

export type AttachmentDraft = ReturnType<typeof useAttachmentDraft>;

function folderLabel(name: string, count: number): string {
	return `${name} · ${count} ${count === 1 ? "file" : "files"}`;
}

export function DraftAttachmentChips({ draft, disabled = false }: { draft: AttachmentDraft; disabled?: boolean }) {
	const root = useRef<HTMLDivElement>(null);
	const { drop, enabled } = draft;
	useEffect(() => {
		const element = root.current;
		if (!element || disabled) return;
		const receive = (event: Event) => {
			const { entries, files } = (event as CustomEvent<{ entries: FileSystemEntry[]; files: File[] }>).detail;
			void drop(entries, files);
		};
		element.addEventListener(ATTACHMENT_DROP_EVENT, receive);
		return () => element.removeEventListener(ATTACHMENT_DROP_EVENT, receive);
	}, [drop, enabled, disabled]);
	if (!draft.enabled && !draft.files.length && !draft.validation) return null;
	const empty = !draft.files.length && !draft.validation;
	return (
		<div ref={root} data-attachment-upload={disabled ? "busy" : ""} className={empty ? "w-full" : "w-full space-y-1 px-2.5 pt-2"}>
			{!empty && <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto">
				{draft.files.map(row => {
					const count = folderCount(row);
					const Icon = count === undefined ? PaperclipIcon : FolderIcon;
					const label = count === undefined ? row.name : folderLabel(row.name, count);
					return (
						<div key={row.key} className="flex min-w-0 items-center gap-2 rounded border px-2 py-1 text-xs">
							<Icon className="size-3 shrink-0" aria-hidden="true" />
							<span className="max-w-64 truncate" title={label}>{label}</span>
							{row.error ? (
								<>
									<span role="alert" className="text-destructive">{row.error}</span>
									<button type="button" className="underline" onClick={() => draft.retry(row)}>Retry</button>
								</>
							) : !row.ready && <progress aria-label={`Uploading ${row.name}`} max={100} value={row.progress} className="w-16" />}
							<button type="button" className="underline" aria-label={`Remove ${row.name}`} onClick={() => draft.remove(row)}>Remove</button>
						</div>
					);
				})}
			</div>}
			{draft.files.map(row => row.folder?.skippedCount
				? <p key={row.key} role="status" className="text-xs text-muted-foreground">{skippedFolderNotice(row.name, row.folder.skippedCount, row.folder.skippedNames)}</p>
				: null)}
			{draft.validation?.split("\n").map((line, index) => <p key={index} role="alert" className="text-xs text-destructive">{line}</p>)}
		</div>
	);
}

export function SavedAttachmentChips({ files, unavailable }: { files: readonly AttachmentReference[]; unavailable: ReadonlySet<string> }) {
	return (
		<div className="flex flex-wrap gap-1 py-1">
			{files.map(({ id, name, fileCount }) => {
				const Icon = fileCount === undefined ? PaperclipIcon : FolderIcon;
				return (
					<div key={id} className="flex min-w-0 items-center gap-2 rounded border px-2 py-1">
						<Icon className="size-3 shrink-0" aria-hidden="true" />
						<span className="break-all">{fileCount === undefined ? name : folderLabel(name, fileCount)}</span>
						{unavailable.has(id) && <span className="text-muted-foreground">{ATTACHMENT_UNAVAILABLE}</span>}
					</div>
				);
			})}
		</div>
	);
}
