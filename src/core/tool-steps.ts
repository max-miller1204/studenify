import type { ShowImageDetails } from "./contracts/chat.ts";

export const TOOL_STEPS: readonly string[] = ["read", "ls", "find", "grep", "list_sessions", "list_propositions"];

export const TOOL_STEP_INPUT_FIELDS: Readonly<Record<string, readonly string[]>> = {
	read: ["path", "offset", "limit"],
	ls: ["path", "limit"],
	find: ["pattern", "path", "limit"],
	grep: ["pattern", "path", "glob", "ignoreCase", "literal", "context", "limit"],
	list_sessions: [],
	list_propositions: ["session"],
	show_image: ["path", "caption"],
};

export const TOOL_STEP_FIELD_TYPES: Readonly<Record<string, "string" | "number" | "boolean">> = {
	path: "string", pattern: "string", glob: "string", session: "string", caption: "string",
	offset: "number", limit: "number", context: "number",
	ignoreCase: "boolean", literal: "boolean",
};

export function declaredToolInput(tool: string, input: unknown): Record<string, string | number | boolean> | undefined {
	if (!Object.hasOwn(TOOL_STEP_INPUT_FIELDS, tool)) return undefined;
	const kept: Record<string, string | number | boolean> = {};
	if (typeof input !== "object" || input === null || Array.isArray(input)) return kept;
	for (const field of TOOL_STEP_INPUT_FIELDS[tool]!) {
		if (!Object.hasOwn(input, field)) continue;
		const value = (input as Record<string, unknown>)[field];
		if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") kept[field] = value;
	}
	return kept;
}

export function toolStepInput(tool: string, input: unknown): unknown {
	return declaredToolInput(tool, input) ?? input;
}

export function streamingToolInput(tool: string, input: unknown): unknown {
	return declaredToolInput(tool, input);
}

export function isAbortedCall(errorText: unknown): boolean {
	return errorText === "Operation aborted" || errorText === "The operation was aborted" || errorText === "This operation was aborted";
}

export function isStoppedCall(part: { type: string; state?: string; errorText?: unknown; stopped?: boolean } | undefined, turnRunning = false): boolean {
	if (!part?.type.startsWith("tool-")) return false;
	return (part.state === "output-error" && isAbortedCall(part.errorText)) || (part.stopped === true && !turnRunning);
}

export function isRejectedCall(errorText: unknown): boolean {
	return typeof errorText === "string" && /^(Validation failed for tool |Invalid tool input for tool |Tool \S+ not found|Tool call ".*" was not executed)/.test(errorText);
}

export function failedCallShowsItsError(tool: string, errorText?: unknown): boolean {
	return (TOOL_STEPS.includes(tool) || tool === "show_image") && !isRejectedCall(errorText);
}

const BIDI_CONTROLS = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

export function plainToolText(text: string): string {
	return text.replace(BIDI_CONTROLS, (control) => `\\u${control.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`);
}

function rawHeadline(tool: string, input: unknown): string {
	const inp = (input ?? {}) as Record<string, unknown>;
	if (tool === "read" || tool === "ls" || tool === "show_image") {
		return typeof inp.path === "string" && inp.path.length > 0 ? inp.path : "~";
	}
	if (typeof inp.pattern === "string") return inp.pattern;
	if (tool === "list_propositions" && typeof inp.session === "string" && inp.session.length > 0) return inp.session;
	return "";
}

function firstCodePoints(text: string, limit: number): string | undefined {
	if (text.length <= limit) return;
	let count = 0;
	let index = 0;
	for (const point of text) {
		if (count === limit) return text.slice(0, index);
		count++;
		index += point.length;
	}
	return;
}

const codePoints = (text: string) => text.length - (text.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g)?.length ?? 0);

export function toolStepHeadline(tool: string, input: unknown, limit = Infinity): string {
	const raw = rawHeadline(tool, declaredToolInput(tool, input) ?? input);
	const cut = Number.isFinite(limit) ? firstCodePoints(raw, limit) : undefined;
	return cut === undefined ? plainToolText(raw) : `${plainToolText(cut)}…`;
}

export const TOOL_TEXT_LINES = 200;
export const TOOL_TEXT_CHARACTERS = 8192;

export function capToolText(text: string): { text: string; note?: string } {
	const body = text.endsWith("\n") ? text.slice(0, -1) : text;
	const lines = body.split("\n");
	const kept = lines.length > TOOL_TEXT_LINES ? lines.slice(0, TOOL_TEXT_LINES).join("\n") : text;
	const cut = firstCodePoints(kept, TOOL_TEXT_CHARACTERS);
	const count = (n: number) => n.toLocaleString("en-US");
	if (cut !== undefined) return { text: cut, note: `Showing the first ${count(TOOL_TEXT_CHARACTERS)} of ${count(codePoints(text))} characters.` };
	if (lines.length > TOOL_TEXT_LINES) return { text: kept, note: `Showing the first ${TOOL_TEXT_LINES} of ${count(lines.length)} lines.` };
	return { text };
}

export function isShowImageDetails(value: unknown): value is ShowImageDetails {
	const v = value as Partial<ShowImageDetails> | null | undefined;
	return (
		typeof v?.snapshotId === "string" &&
		/^[a-f0-9]{64}$/.test(v.snapshotId) &&
		(v.mimeType === "image/png" || v.mimeType === "image/jpeg") &&
		typeof v.path === "string" &&
		typeof v.width === "number" &&
		typeof v.height === "number"
	);
}

export function toolStepOutput(output: unknown): string | null {
	if (output == null) return null;
	if (typeof output === "string") return output;
	if (typeof output === "object" && "text" in (output as Record<string, unknown>)) {
		const o = output as { text?: unknown; images?: unknown[] };
		const text = typeof o.text === "string" ? o.text : null;
		const n = Array.isArray(o.images) ? o.images.length : 0;
		return n > 0 ? `${text ?? ""}\n[${n} image${n > 1 ? "s" : ""} attached to the model]`.trim() : text;
	}
	try {
		return JSON.stringify(output, null, 2);
	} catch {
		return String(output);
	}
}
