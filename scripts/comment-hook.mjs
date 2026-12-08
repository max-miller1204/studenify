import * as fs from "node:fs";
import * as path from "node:path";
import { MESSAGE, isOwned } from "./lib/comment-scope.mjs";

function realPath(absolute) {
	const missing = [];
	let current = absolute;
	while (!fs.existsSync(current)) {
		const parent = path.dirname(current);
		if (parent === current) return absolute;
		missing.unshift(path.basename(current));
		current = parent;
	}
	return path.join(fs.realpathSync(current), ...missing);
}

function replace(text, oldString, newString, all) {
	if (oldString === "") return text === "" ? newString : null;
	if (all) return text.includes(oldString) ? text.split(oldString).join(newString) : null;
	const index = text.indexOf(oldString);
	return index < 0 ? null : text.slice(0, index) + newString + text.slice(index + oldString.length);
}

function texts(current, input, toolName) {
	if (toolName === "Write") return typeof input.content === "string" ? { before: current ?? "", after: input.content } : null;
	const edits = toolName === "MultiEdit" ? input.edits : toolName === "Edit" ? [input] : null;
	if (!Array.isArray(edits) || !edits.every(edit => typeof edit?.old_string === "string" && typeof edit.new_string === "string")) return null;
	let text = current ?? "";
	for (const edit of edits) {
		const next = replace(text, edit.old_string, edit.new_string, edit.replace_all === true);
		if (next === null) return { before: edits.map(edit => edit.old_string).join("\n"), after: edits.map(edit => edit.new_string).join("\n") };
		text = next;
	}
	return { before: current ?? "", after: text };
}

function blocked(text) {
	process.stderr.write(text);
	process.exit(2);
}

let project, absolute, relative, change;
try {
	const event = JSON.parse(fs.readFileSync(0, "utf8"));
	const input = event.tool_input ?? {};
	if (!["Write", "Edit", "MultiEdit"].includes(event.tool_name) || typeof input.file_path !== "string") process.exit(0);
	project = fs.realpathSync(process.env.CLAUDE_PROJECT_DIR || path.resolve(import.meta.dirname, ".."));
	absolute = realPath(path.resolve(project, input.file_path));
	relative = path.relative(project, absolute).replaceAll(path.sep, "/");
	if (!isOwned(relative)) process.exit(0);
	const current = fs.existsSync(absolute) ? fs.readFileSync(absolute, "utf8") : null;
	change = texts(current, input, event.tool_name);
	if (!change) process.exit(0);
} catch (error) {
	process.stderr.write(`comment hook could not run: ${error instanceof Error ? error.message : String(error)}\n`);
	process.exit(1);
}

let added;
try {
	const { createCommentRule, findComments, normalizeComment } = await import("./lib/comment-rule.mjs");
	const rule = createCommentRule(project);
	const after = rule.violations(relative, change.after);
	const earlier = new Set(findComments(relative, change.before).map(range => normalizeComment(change.before.slice(range.pos, range.end))));
	const before = new Map();
	if (after.some(violation => earlier.has(normalizeComment(violation.text)))) for (const violation of rule.violations(relative, change.before)) {
		const key = normalizeComment(violation.text);
		before.set(key, (before.get(key) ?? 0) + 1);
	}
	added = [];
	for (const violation of after) {
		const key = normalizeComment(violation.text);
		const left = before.get(key) ?? 0;
		if (left > 0) before.set(key, left - 1);
		else added.push(violation.text);
	}
} catch (error) {
	blocked(`${MESSAGE}\nThe comment check could not run (${error instanceof Error ? error.message : String(error)}), so this write is blocked. Run npm ci in ${project} and try again.\n`);
}
if (added.length) blocked(`${MESSAGE}\n${added.map(text => text.split("\n")[0].trim()).join("\n")}\n`);
process.exit(0);
