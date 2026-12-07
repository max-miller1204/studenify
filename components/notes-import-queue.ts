import { extensionLabel, isImportable, MAX_IMPORT_BYTES, notesPath, unsafeSummary, unsupportedSummary, validNotesPath } from "@/lib/notes-import-limits";
import { convertHeicToJpeg, heicFailureMessage, isHeicImageFile } from "@/lib/heic";
import type { NotesImportResult } from "./notes-import";

export { notesPath, unsafeSummary, unsupportedSummary };
const hiddenInFolder = (file: File): boolean => file.webkitRelativePath.split("/").slice(1).some((part) => part.startsWith("."));
export interface ImportQueueSnapshot {
	importing: boolean;
	errors: string[];
	notices: string[];
	completion: number;
}
export const EMPTY_IMPORT_QUEUE: ImportQueueSnapshot = { importing: false, errors: [], notices: [], completion: 0 };

export function createNotesImportQueue(post: (files: readonly File[], group?: string) => Promise<NotesImportResult[]>) {
	const listeners = new Set<() => void>();
	const pending: ({ file: File; index: number } | { group: string; label: string; files: File[]; index: number })[] = [];
	const failures = new Map<number, string>();
	const notices = new Map<number, string>();
	let active = 0, sequence = 0;
	let snapshot = EMPTY_IMPORT_QUEUE;
	const ordered = (map: Map<number, string>) => [...map].sort(([a], [b]) => a - b).map(([, text]) => text);
	const publish = (completed = false) => {
		snapshot = { importing: active > 0 || pending.length > 0, errors: ordered(failures), notices: ordered(notices), completion: snapshot.completion + Number(completed) };
		for (const listener of [...listeners]) listener();
	};
	// Normalize a synchronously throwing transport to the same async settlement.
	// HEIC photos become JPEG here, just before upload (T3's attachment flow).
	const send = async (file: File) => {
		if (!isHeicImageFile(file)) return post([file]);
		const converted = await convertHeicToJpeg(file);
		if (!converted.ok) throw new Error(heicFailureMessage(converted.reason));
		if (file.webkitRelativePath) Object.defineProperty(converted.file, "webkitRelativePath", { value: file.webkitRelativePath });
		return post([converted.file]);
	};
	function pump(): void {
		while (active < 3 && pending.length > 0) {
			const item = pending.shift()!;
			const { index } = item;
			const label = "group" in item ? item.label : notesPath(item.file);
			active++;
			void (async () => {
				try {
					const [r] = "group" in item ? await post(item.files, item.group) : await send(item.file);
					if (!r) throw new Error("Invalid import response. Check the graph before retrying.");
					if (!r.ok) {
						const details = [r.provider, r.missing?.join(", "), r.slots?.join(", ")].filter(Boolean);
						failures.set(index, `${"group" in item ? label : r.filePath}: ${r.error}${r.code ? `\n${[r.code, ...details].join(" — ")}` : ""}`);
					} else if (r.notice) notices.set(index, `${"group" in item ? label : r.filePath}: ${r.notice}`);
				} catch (error) {
					failures.set(index, `${label}: ${error instanceof Error ? error.message : String(error)}`);
				} finally {
					active--;
					pump();
					publish(active === 0 && pending.length === 0);
				}
			})();
		}
	}
	return {
		getSnapshot: () => snapshot,
		subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
		append(files: readonly File[]) {
			if (files.length === 0) return;
			if (!snapshot.importing) { failures.clear(); notices.clear(); sequence = 0; }
			const unsafe: number[] = [], unsupported: { index: number; extension: string }[] = [];
			for (const file of files) {
				const index = sequence++;
				const path = notesPath(file);
				if (file.webkitRelativePath && hiddenInFolder(file)) continue;
				if (!validNotesPath(path, file.name)) unsafe.push(index);
				else if (!isImportable(file.name)) unsupported.push({ index, extension: extensionLabel(file.name) });
				else if (file.size > MAX_IMPORT_BYTES) failures.set(index, `${path}: Too big. Max 25 MB.`);
				else pending.push({ file, index });
			}
			if (unsafe.length > 0) failures.set(unsafe[0]!, unsafeSummary(unsafe.length));
			if (unsupported.length > 0) failures.set(unsupported[0]!.index, unsupportedSummary(unsupported.map(({ extension }) => extension)));
			const hadWork = active > 0 || pending.length > 0;
			pump();
			publish(!hadWork);
		},
		appendGroup(group: string, files: readonly File[]) {
			if (files.length === 0) return;
			if (!snapshot.importing) { failures.clear(); notices.clear(); sequence = 0; }
			pending.push({ group, label: `${group} (${files.length} code ${files.length === 1 ? "file" : "files"})`, files: [...files], index: sequence++ });
			pump();
			publish();
		},
		report(lines: readonly string[]) {
			if (lines.length === 0) return;
			if (!snapshot.importing) { failures.clear(); notices.clear(); sequence = 0; }
			for (const line of lines) failures.set(sequence++, line);
			publish();
		},
	};
}
