// .github/CODEOWNERS is GitHub's backstop for the merge gate
// (.agents/merge-gate.md): it names the owner on exactly the gate's Held paths.
// This fails when the two drift apart:
// - every CODEOWNERS line is one pattern owned by the owner alone;
// - CODEOWNERS has no catch-all, which would hold every PR;
// - `/.github/` and `/.agents/merge-gate.md` are always Held;
// - CODEOWNERS and the gate's "Held paths" list hold the same patterns;
// - every pattern matches at least one tracked file, so a renamed or deleted
//   path cannot leave its replacement unheld without anyone noticing.
//
// Patterns use the CODEOWNERS subset this repository needs: anchored at the
// root with a leading `/`, or matching at any depth with a leading `**/`; `*`
// and `?` within one path segment; a trailing `/` for a directory.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..", "..");
const OWNER = "@max-miller1204";
const ALWAYS_HELD = ["/.github/", "/.agents/merge-gate.md"];

function codeowners() {
	return fs
		.readFileSync(path.join(ROOT, ".github", "CODEOWNERS"), "utf8")
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line && !line.startsWith("#"))
		.map((line) => {
			const [pattern, ...owners] = line.split(/\s+/);
			return { line, pattern, owners };
		});
}

// The patterns of the gate's "## Held paths" section: the first code span of
// each list item, up to the next level-2 heading.
function heldPaths() {
	const text = fs.readFileSync(path.join(ROOT, ".agents", "merge-gate.md"), "utf8");
	const start = text.indexOf("\n## Held paths\n");
	assert.notEqual(start, -1, ".agents/merge-gate.md has no \"## Held paths\" section");
	const rest = text.slice(start + 1);
	const next = rest.indexOf("\n## ", 1);
	const section = next === -1 ? rest : rest.slice(0, next);
	return section
		.split("\n")
		.filter((line) => line.startsWith("- "))
		.map((line) => {
			const match = /^- `([^`]+)`: \S/.exec(line);
			assert.ok(match, `Held path entries look like "- \`/path\`: reason", got: ${line}`);
			return match[1];
		});
}

function trackedFiles() {
	return execFileSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8" }).split("\0").filter(Boolean);
}

/** A CODEOWNERS pattern as a RegExp over repo-relative paths. */
function patternRegExp(pattern) {
	let body = pattern;
	let prefix = "^";
	if (body.startsWith("**/")) {
		prefix = "^(?:.*/)?";
		body = body.slice(3);
	} else {
		assert.ok(body.startsWith("/"), `${pattern}: anchor it with a leading / (or **/ for any depth)`);
		body = body.slice(1);
	}
	const directory = body.endsWith("/");
	if (directory) body = body.slice(0, -1);
	assert.ok(body.length > 0, `${pattern}: matches everything`);
	assert.doesNotMatch(body, /[[\]\\!#]|\*\*/, `${pattern}: uses syntax this check does not read`);
	const source = body
		.split("")
		.map((char) => (char === "*" ? "[^/]*" : char === "?" ? "[^/]" : char.replace(/[.+^${}()|]/g, "\\$&")))
		.join("");
	// A directory pattern owns everything under it; any other pattern names a
	// file, or a directory and everything under it.
	return new RegExp(`${prefix}${source}${directory ? "/.+" : "(?:/.+)?"}$`);
}

test("each CODEOWNERS line is one pattern owned by the owner alone", () => {
	for (const { line, owners } of codeowners()) assert.deepEqual(owners, [OWNER], line);
});

test("CODEOWNERS has no catch-all", () => {
	for (const { pattern } of codeowners()) {
		assert.ok(!["*", "/*", "**", "/**", "/**/*", "**/*", "/"].includes(pattern), `${pattern} holds every file`);
	}
});

test("the gate and .github/ are always Held", () => {
	const patterns = codeowners().map(({ pattern }) => pattern);
	for (const held of ALWAYS_HELD) {
		assert.ok(patterns.includes(held), `CODEOWNERS is missing ${held}`);
		assert.ok(heldPaths().includes(held), `.agents/merge-gate.md is missing ${held}`);
	}
});

test("CODEOWNERS and the gate's Held paths list the same patterns, once each", () => {
	const owned = codeowners().map(({ pattern }) => pattern);
	const held = heldPaths();
	assert.deepEqual(owned.filter((p, i) => owned.indexOf(p) !== i), [], "CODEOWNERS repeats a pattern");
	assert.deepEqual(held.filter((p, i) => held.indexOf(p) !== i), [], "the gate repeats a Held path");
	assert.deepEqual(owned.filter((p) => !held.includes(p)), [], "in CODEOWNERS but not in the gate's Held paths");
	assert.deepEqual(held.filter((p) => !owned.includes(p)), [], "in the gate's Held paths but not in CODEOWNERS");
});

test("every CODEOWNERS pattern matches a tracked file", () => {
	const files = trackedFiles();
	assert.ok(files.length > 0, "git ls-files listed nothing");
	for (const { pattern } of codeowners()) {
		const regexp = patternRegExp(pattern);
		assert.ok(files.some((file) => regexp.test(file)), `${pattern} matches no tracked file`);
	}
});

test("the pattern reader follows CODEOWNERS matching", () => {
	const cases = [
		["/.github/", ".github/workflows/ci.yml", true],
		["/.github/", "docs/.github/x", false],
		["/proxy.ts", "proxy.ts", true],
		["/proxy.ts", "lib/proxy.ts", false],
		["/src/store/", "src/store/chats.ts", true],
		["/src/store/", "src/store", false],
		["/electron/*update*", "electron/nightly-updater.cjs", true],
		["/electron/*update*", "electron/update-parts/a.js", true],
		["/electron/*update*", "electron/sub/update.cjs", false],
		["/electron/*update*", "electron/main.cjs", false],
		["/src/server/web-subscription*", "src/server/web-subscriptions.ts", true],
		["**/*LICENSE*", "LICENSE", true],
		["**/*LICENSE*", "plugins/flashcards/FSRS-LICENSE.txt", true],
		["**/*LICENSE*", "docs/licenses.md", false],
		["**/licenses/", "plugins/rich-code-blocks/licenses/GPL-3.0.txt", true],
		["/config.ts", "config.tsx", false],
	];
	for (const [pattern, file, expected] of cases) {
		assert.equal(patternRegExp(pattern).test(file), expected, `${pattern} on ${file}`);
	}
	assert.throws(() => patternRegExp("proxy.ts"), /anchor/);
	assert.throws(() => patternRegExp("/src/**/x.ts"), /syntax/);
});
