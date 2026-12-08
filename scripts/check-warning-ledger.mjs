import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { findComments, lineLocator } from "./lib/comment-rule.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const LEDGER = path.join(ROOT, "docs", "specs", "m3b-warning-ledger.json");
const WARNING = /\b(note|workaround|never|must)\b/i;
const SOURCE = /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts|css)$/;
const SKIPPED = /(^|\/)(node_modules|vendor|dist|\.sdk|public)\//;
const OUTCOMES = new Set(["test", "lint", "issue", "no-hazard"]);

const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 });

export function ownedSources(commit) {
	return git("ls-tree", "-r", "--name-only", commit).split("\n").filter(file => SOURCE.test(file) && !SKIPPED.test(file) && !file.endsWith(".d.ts") && !file.startsWith(".github/"));
}

export function warningComments(file, text) {
	const locate = lineLocator(text), lineOf = position => locate(position).line - 1;
	const blocks = [];
	for (const range of findComments(file, text)) {
		const body = text.slice(range.pos, range.end), last = blocks.at(-1);
		if (last && body.startsWith("//") && last.text.startsWith("//") && lineOf(range.pos) === last.endLine + 1 && text.slice(last.end, range.pos).trim() === "") Object.assign(last, { end: range.end, endLine: lineOf(range.end - 1), text: last.text + "\n" + body });
		else blocks.push({ end: range.end, line: lineOf(range.pos), endLine: lineOf(range.end - 1), text: body });
	}
	return blocks.filter(block => WARNING.test(block.text)).map(block => ({ id: `${file}:${block.line + 1}`, text: block.text }));
}

export function checkLedger(ledger) {
	const problems = [], commit = ledger.base;
	const expected = new Map();
	for (const file of ownedSources(commit)) for (const warning of warningComments(file, git("show", `${commit}:${file}`))) expected.set(warning.id, warning);
	const entries = new Map();
	for (const entry of ledger.entries) {
		if (entries.has(entry.id)) problems.push(`${entry.id}: listed twice`);
		entries.set(entry.id, entry);
		if (!expected.has(entry.id)) problems.push(`${entry.id}: not a warning comment at ${commit}`);
		if (!OUTCOMES.has(entry.outcome)) problems.push(`${entry.id}: unknown outcome ${entry.outcome}`);
		if (entry.outcome !== "no-hazard" && !entry.ref) problems.push(`${entry.id}: ${entry.outcome} needs a ref`);
		if (!entry.reason) problems.push(`${entry.id}: needs a reason`);
		if (entry.outcome === "test" && entry.ref) {
			const pending = /\(#\d+\)$/.test(entry.ref);
			const refs = entry.ref.replace(/\s*\(#\d+\)$/, "").split(";").map(part => part.trim()).filter(Boolean);
			if (!refs.length) problems.push(`${entry.id}: test needs at least one path:line ref`);
			for (const ref of refs) {
				const match = ref.match(/^([^\s:]+):([1-9]\d*)$/);
				if (!match) { problems.push(`${entry.id}: test ref ${ref} is not path:line`); continue; }
				const file = path.join(ROOT, match[1]);
				if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { problems.push(`${entry.id}: test file ${match[1]} does not exist`); continue; }
				if (!pending && Number(match[2]) > fs.readFileSync(file, "utf8").split("\n").length) problems.push(`${entry.id}: test ref ${ref} is past the end of the file`);
			}
		}
		if (entry.outcome === "issue" && !/^https:\/\/github\.com\/max-miller1204\/studenify\/issues\/\d+$/.test(entry.ref)) problems.push(`${entry.id}: issue ref must be a studenify issue URL`);
	}
	for (const id of expected.keys()) if (!entries.has(id)) problems.push(`${id}: missing from the ledger`);
	return { expected: expected.size, listed: entries.size, problems };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
	const result = checkLedger(JSON.parse(fs.readFileSync(LEDGER, "utf8")));
	for (const problem of result.problems) console.error(problem);
	console.log(`${result.expected} warning comments at base, ${result.listed} in the ledger, ${result.problems.length} problems`);
	process.exit(result.problems.length ? 1 : 0);
}
