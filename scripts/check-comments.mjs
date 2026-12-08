import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { createCommentRule, formatViolation, isOwned, ownedFiles } from "./lib/comment-rule.mjs";

const git = (root, args) => execFileSync("git", args, { cwd: root, maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] });

function repoRoot() {
	try { return git(process.cwd(), ["rev-parse", "--show-toplevel"]).toString("utf8").trim(); } catch { return process.cwd(); }
}

function stagedText(root, file) {
	try { return git(root, ["show", `:${file}`]).toString("utf8"); } catch { return null; }
}

function worktreeText(root, file) {
	const absolute = path.join(root, file);
	const stat = fs.lstatSync(absolute, { throwIfNoEntry: false });
	return stat?.isFile() ? fs.readFileSync(absolute, "utf8") : null;
}

const args = process.argv.slice(2);
const separator = args.indexOf("--");
const options = separator < 0 ? args : args.slice(0, separator);
const unknown = options.find(arg => arg.startsWith("-") && arg !== "--staged");
if (unknown) {
	console.error(`Unknown option ${unknown}. Usage: node scripts/check-comments.mjs [--staged] [--] [file...]`);
	process.exit(2);
}
const staged = options.includes("--staged");
const paths = [...options.filter(arg => arg !== "--staged"), ...(separator < 0 ? [] : args.slice(separator + 1))];
const root = repoRoot();
const named = paths.map(arg => path.relative(root, path.resolve(arg)).replaceAll(path.sep, "/"));
let files;
if (named.length) files = [...new Set(named)].filter(isOwned);
else if (staged) files = git(root, ["diff", "--cached", "--name-only", "-z", "--diff-filter=ACMR"]).toString("utf8").split("\0").filter(isOwned);
else files = ownedFiles(root);

const texts = new Map(files.map(file => [file, staged ? stagedText(root, file) : worktreeText(root, file)]));
const rule = createCommentRule(root, { readFile: file => texts.get(file) });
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
