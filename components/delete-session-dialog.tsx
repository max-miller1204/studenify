"use client";

import { useEffect, useState, type ReactElement, type ReactNode } from "react";
import { HostDialog } from "@/components/host-dialog";
import { DELETE_SESSION_COPY, type ChatDeleteMode, type ChatListItem, type FolderDeletionScope } from "@/src/core";
import { beginSessionDelete, beginSessionDeletes } from "@/components/session-deletion";

export const TRACES_COPY = {
	testid: "delete-traces",
	checkbox: "delete-traces-checkbox",
	title: DELETE_SESSION_COPY.tracesTitle,
	body: DELETE_SESSION_COPY.tracesBody,
};

export interface DeleteDialogCopy {
	label: string;
	testid: string;
	heading: string;
	body: string;
	traces: { title: string; body: string };
}

export const SESSION_DELETE_COPY: DeleteDialogCopy = {
	label: "Delete session",
	testid: "delete-session-dialog",
	heading: DELETE_SESSION_COPY.title,
	body: DELETE_SESSION_COPY.body,
	traces: TRACES_COPY,
};

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function folderDeleteCopy(input: { sessions: number; subfolders: number; notes: number; parentName: string | null }): DeleteDialogCopy {
	const what = [count(input.sessions, "session", "sessions"), ...(input.subfolders ? [count(input.subfolders, "subfolder", "subfolders")] : [])].join(" and ");
	const notes = input.notes
		? ` ${count(input.notes, "imported notes file", "imported notes files")} inside ${input.notes === 1 ? "moves" : "move"} to ${input.parentName === null ? "the top level" : `“${input.parentName}”`}.`
		: "";
	return {
		label: "Delete folder",
		testid: "delete-folder-dialog",
		heading: "Delete folder?",
		body: `This permanently removes the folder and the ${what} inside — the sessions’ messages, background jobs, and extraction records. Everything they added to the graph stays unless you check below.${notes} This cannot be undone.`,
		traces: {
			title: "Also remove their graph traces",
			body: "These sessions’ topics, links, and events leave the graph too. Topics other sessions or imported notes also cover survive; topics only these sessions created are removed entirely.",
		},
	};
}

export function DeleteSessionDialog({
	chat,
	onClose,
	onDeleted,
}: {
	chat: Pick<ChatListItem, "id" | "title"> | null;
	onClose: () => void;
	onDeleted: (id: string, mode: ChatDeleteMode, graphRevision: number) => void;
}) {
	const [traces, setTraces] = useState(false);
	const [busy, setBusy] = useState(false);
	const [failure, setFailure] = useState<{ code: string; error: string } | null>(null);

	useEffect(() => {
		if (!chat) {
			setTraces(false);
			setBusy(false);
			setFailure(null);
		}
	}, [chat]);

	const run = async () => {
		if (!chat || busy) return;
		const mode: ChatDeleteMode = traces ? "delete-nodes" : "preserve-graph";
		setBusy(true);
		setFailure(null);
		const settle = beginSessionDelete(chat.id);
		try {
			const res = await fetch(`/api/chats/${chat.id}?mode=${mode}`, { method: "DELETE" });
			settle(res.ok);
			const body = (await res.json().catch(() => ({}))) as {
				ok?: boolean;
				error?: string;
				code?: string;
				graphRevision?: number;
			};
			if (!res.ok) {
				setFailure({ code: body.code ?? "error", error: body.error ?? `Delete failed (${res.status})` });
				setBusy(false);
				return;
			}
			onDeleted(chat.id, mode, body.graphRevision ?? 0);
		} catch {
			settle(false);
			setFailure({ code: "network", error: "Delete failed — network error. Try again." });
			setBusy(false);
		}
	};

	if (!chat) return null;

	return <DeleteSessionBody
				chat={chat}
				traces={traces}
				busy={busy}
				failure={failure}
				onTraces={(next) => setTraces(next)}
				onClose={onClose}
				onRun={() => void run()}
				renderFrame={(frame) => <HostDialog open frame={frame} onClose={() => {
					if (busy) return "blocked";
					onClose(); return "closed";
				}} backdropProps={{ className: "fixed inset-0 z-50 flex items-center justify-center bg-background/80" }}>{frame.props.children}</HostDialog>}
			/>;
}

export function DeleteSessionBody({
	chat,
	traces,
	busy,
	failure,
	onTraces,
	onClose,
	onRun,
	renderFrame,
	copy = SESSION_DELETE_COPY,
}: {
	chat: Pick<ChatListItem, "id" | "title">;
	traces: boolean;
	busy: boolean;
	failure: { code: string; error: string } | null;
	onTraces: (next: boolean) => void;
	onClose: () => void;
	onRun: () => void;
	renderFrame?: (frame: ReactElement<{ children: ReactNode }>) => ReactNode;
	copy?: DeleteDialogCopy;
}) {
	const frame = (
		<div
			role="dialog"
			aria-modal="true"
			aria-label={copy.label}
			data-testid={copy.testid}
			onClick={(e) => e.stopPropagation()}
			className="w-[32rem] max-w-[calc(100vw-2rem)] rounded-xl border bg-card p-5 shadow-xl"
		>
			<h2 className="text-sm font-semibold text-destructive">{copy.heading}</h2>
			<div className="mt-1.5">
				<code data-testid="session-name-code" className="font-mono text-sm text-foreground">
					{chat.title}
				</code>
			</div>
			<p className="mt-2 text-sm text-muted-foreground">{copy.body}</p>
			<label
				data-testid={TRACES_COPY.testid}
				className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-lg border border-border/60 px-4 py-3"
			>
				<input
					type="checkbox"
					data-testid={TRACES_COPY.checkbox}
					checked={traces}
					onChange={(e) => onTraces(e.target.checked)}
					disabled={busy}
					className="mt-0.5 size-4 shrink-0 accent-primary"
				/>
				<span className="min-w-0">
					<span className="block text-sm text-foreground">{copy.traces.title}</span>
					<span className="mt-1 block text-xs text-muted-foreground">{copy.traces.body}</span>
				</span>
			</label>
			{failure && (
				<div
					role="alert"
					data-testid="delete-failure"
					className="mt-3 rounded-sm border border-border/60 px-3 py-2 text-xs"
				>
					<span className="text-foreground">{failure.error}</span>
					<button
						type="button"
						data-testid="delete-retry"
						onClick={onRun}
						disabled={busy}
						className="ml-3 text-xs text-foreground underline-offset-2 hover:underline disabled:opacity-40"
					>
						{DELETE_SESSION_COPY.retry}
					</button>
				</div>
			)}
			<div className="mt-4 flex justify-end gap-2">
				<button
					type="button"
					data-testid="delete-cancel"
					onClick={onClose}
					disabled={busy}
					className="rounded-sm px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
				>
					{DELETE_SESSION_COPY.cancel}
				</button>
				<button
					type="button"
					data-testid="delete-confirm"
					onClick={onRun}
					disabled={busy}
					className="rounded-sm border border-destructive/50 bg-destructive/10 px-3 py-1.5 text-xs text-destructive transition-colors hover:bg-destructive/20 disabled:opacity-40"
				>
					{busy ? DELETE_SESSION_COPY.busy : DELETE_SESSION_COPY.confirm}
				</button>
			</div>
		</div>
	);
	return renderFrame ? renderFrame(frame) : frame;
}
export function DeleteFolderDialog({
	folder,
	onClose,
	onDeleted,
	onPartlyDeleted,
	onStale,
}: {
	folder: { id: string; name: string; copy: DeleteDialogCopy; scope: FolderDeletionScope } | null;
	onStale: (message: string) => void;
	onClose: () => void;
	onDeleted: (result: { deletedChatIds: string[]; graphRevision: number }) => void;
	onPartlyDeleted?: (deletedChatIds: string[]) => void;
}) {
	const [traces, setTraces] = useState(false);
	const [busy, setBusy] = useState(false);
	const [failure, setFailure] = useState<{ code: string; error: string } | null>(null);
	useEffect(() => {
		if (!folder) {
			setTraces(false);
			setBusy(false);
			setFailure(null);
		}
	}, [folder]);

	const run = async () => {
		if (!folder || busy) return;
		const mode: ChatDeleteMode = traces ? "delete-nodes" : "preserve-graph";
		setBusy(true);
		setFailure(null);
		const settle = beginSessionDeletes(folder.scope.chatIds);
		try {
			const res = await fetch(`/api/graph/sources/folders/${encodeURIComponent(folder.id)}?mode=${mode}`, {
				method: "DELETE",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(folder.scope),
			});
			const body = (await res.json().catch(() => ({}))) as { error?: string; code?: string; graphRevision?: number; deletedChatIds?: string[] };
			settle(res.ok ? body.deletedChatIds ?? folder.scope.chatIds : body.deletedChatIds ?? []);
			if (body.code === "folder_scope_changed" || body.code === "not_found") {
				onStale(body.error ?? "This folder changed. Nothing was deleted.");
				return;
			}
			if (!res.ok) {
				if (body.deletedChatIds?.length) onPartlyDeleted?.(body.deletedChatIds);
				setFailure({ code: body.code ?? "error", error: body.error ?? `Delete failed (${res.status})` });
				setBusy(false);
				return;
			}
			onDeleted({ deletedChatIds: body.deletedChatIds ?? folder.scope.chatIds, graphRevision: body.graphRevision ?? 0 });
		} catch {
			settle([]);
			setFailure({ code: "network", error: "Delete failed — network error. Try again." });
			setBusy(false);
		}
	};

	if (!folder) return null;
	return <DeleteSessionBody
				chat={{ id: folder.id, title: folder.name }}
				copy={folder.copy}
				traces={traces}
				busy={busy}
				failure={failure}
				onTraces={(next) => setTraces(next)}
				onClose={onClose}
				onRun={() => void run()}
				renderFrame={(frame) => <HostDialog open frame={frame} onClose={() => {
					if (busy) return "blocked";
					onClose(); return "closed";
				}} backdropProps={{ className: "fixed inset-0 z-50 flex items-center justify-center bg-background/80" }}>{frame.props.children}</HostDialog>}
			/>;
}
