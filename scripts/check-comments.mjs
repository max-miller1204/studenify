import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { createCommentRule, formatViolation, isOwned, ownedFiles } from "./lib/comment-rule.mjs";

const git = (root, args, input) => execFileSync("git", args, { cwd: root, input, maxBuffer: 1 << 28 });

function repoRoot() {
	try { return git(process.cwd(), ["rev-parse", "--show-toplevel"]).toString("utf8").trim(); } catch { return process.cwd(); }
}

function stagedTexts(root, files) {
	const texts = new Map();
	if (!files.length) return texts;
	const output = git(root, ["cat-file", "--batch"], files.map(file => `:${file}\n`).join(""));
	let offset = 0;
	for (const file of files) {
		const newline = output.indexOf(10, offset);
		const header = output.subarray(offset, newline).toString("utf8");
		offset = newline + 1;
		const match = /^\S+ (\S+) (\d+)$/.exec(header);
		if (!match) continue;
		const size = Number(match[2]);
		if (match[1] === "blob") texts.set(file, output.subarray(offset, offset + size).toString("utf8"));
		offset += size + 1;
	}
	return texts;
}

function worktreeText(root, file) {
	const absolute = path.join(root, file);
	const stat = fs.lstatSync(absolute, { throwIfNoEntry: false });
	return stat?.isFile() ? fs.readFileSync(absolute, "utf8") : null;
}

const args = process.argv.slice(2);
const unknown = args.find(arg => arg.startsWith("-") && arg !== "--staged");
if (unknown) {
	console.error(`Unknown option ${unknown}. Usage: node scripts/check-comments.mjs [--staged] [file...]`);
	process.exit(2);
}
const staged = args.includes("--staged");
const root = repoRoot();
const named = args.filter(arg => arg !== "--staged").map(arg => path.relative(root, path.resolve(arg)).replaceAll(path.sep, "/"));
let files;
if (named.length) files = [...new Set(named)].filter(isOwned);
else if (staged) files = git(root, ["diff", "--cached", "--name-only", "-z", "--diff-filter=ACMR"]).toString("utf8").split("\0").filter(isOwned);
else files = ownedFiles(root);

const texts = staged ? stagedTexts(root, files) : new Map(files.map(file => [file, worktreeText(root, file)]));
const rule = createCommentRule(root);
let checked = 0;
const found = [];
for (const file of files) {
	const text = texts.get(file);
	if (text == null) continue;
	checked++;
	found.push(...rule.violations(file, text));
}
for (const violation of found) console.log(formatViolation(violation));
console.log(`${checked} file${checked === 1 ? "" : "s"} checked, ${found.length} violation${found.length === 1 ? "" : "s"}`);
process.exitCode = found.length ? 1 : 0;
