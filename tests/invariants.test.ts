import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, it } from "node:test";

const ROOT = path.resolve(import.meta.dirname, "..");
const DOC = "docs/invariants.md";
const IDS = ["INV-UPDATE-1", "INV-BOUNDARY-1", "INV-REMOTE-1", "INV-DATA-1"];
const PROPERTY_TESTED = ["INV-UPDATE-1", "INV-REMOTE-1", "INV-DATA-1"];

type ListName = "npm" | "launcher" | "hand";

interface Invariant {
	id: string;
	lists: Record<ListName, string[]>;
	problems: string[];
}

const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");

function parseInvariants(markdown: string): Invariant[] {
	const sections = markdown.split(/^## /m).slice(1);
	return sections.map((section) => {
		const [heading = "", ...body] = section.split("\n");
		const invariant: Invariant = { id: heading.trim(), lists: { npm: [], launcher: [], hand: [] }, problems: [] };
		const start = body.findIndex((line) => line === "Guarded by:");
		if (start < 0) {
			invariant.problems.push(`${invariant.id}: no "Guarded by:" section in ${DOC}`);
			return invariant;
		}
		let list: ListName | undefined;
		for (const line of body.slice(start + 1)) {
			if (line.trim() === "") continue;
			if (line === "Tests (`npm test`):") list = "npm";
			else if (/^Launcher tests \(`[^`]+`\):$/.test(line)) list = "launcher";
			else if (line === "By hand:") list = "hand";
			else if (line.startsWith("- ") && list) {
				if (list === "hand") { invariant.lists.hand.push(line.slice(2)); continue; }
				const file = /^- `([^`]+)`/.exec(line)?.[1];
				if (file) invariant.lists[list].push(file);
				else invariant.problems.push(`${invariant.id}: a ${list} entry names no test file in backticks: ${line}`);
			} else invariant.problems.push(`${invariant.id}: unexpected line under "Guarded by:": ${line}`);
		}
		return invariant;
	});
}

function globPattern(glob: string): RegExp {
	const escaped = glob.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*");
	return new RegExp(`^${escaped}$`);
}

function npmTestGlobs(): string[] {
	const pkg: unknown = JSON.parse(read("package.json"));
	const scripts = pkg && typeof pkg === "object" && "scripts" in pkg ? pkg.scripts : undefined;
	const test = scripts && typeof scripts === "object" && "test" in scripts ? scripts.test : undefined;
	return typeof test === "string" ? test.split(/\s+/).filter((token) => token.includes("*")) : [];
}

function launcherTestGlobs(): string[] {
	const ci = read(".github/workflows/ci.yml");
	const start = ci.search(/^\s+name: Launcher tests$/m);
	if (start < 0) return [];
	const rest = ci.slice(start);
	const end = rest.slice(1).search(/^ {2}[A-Za-z][\w-]*:\s*$/m);
	const job = end < 0 ? rest : rest.slice(0, end + 1);
	const command = /^\s+(?:- )?run: node --test (.+)$/m.exec(job)?.[1] ?? "";
	return command.split(/\s+/).filter((token) => token.includes("*"));
}

function fcAssertCalls(source: string): string[] {
	const calls: string[] = [];
	for (let start = source.indexOf("fc.assert("); start >= 0; start = source.indexOf("fc.assert(", start + 1)) {
		let depth = 0;
		for (let i = start + "fc.assert".length; i < source.length; i++) {
			if (source[i] === "(") depth++;
			else if (source[i] === ")" && --depth === 0) {
				calls.push(source.slice(start, i + 1));
				break;
			}
		}
	}
	return calls;
}

function isSeededPropertyTest(file: string): boolean {
	const source = read(file);
	const calls = fcAssertCalls(source);
	return /^import\s+[^;]*\bfrom\s+["']fast-check["'];?$/m.test(source) && calls.length > 0 && calls.every((call) => /\bseed:\s*-?\d+\b/.test(call));
}

const invariants = parseInvariants(read(DOC));

describe(`the invariants in ${DOC}`, () => {
	it("are exactly the agreed ones, each with a well-formed Guarded by section", () => {
		assert.deepEqual(invariants.map((invariant) => invariant.id), IDS);
		assert.deepEqual(invariants.flatMap((invariant) => invariant.problems), []);
	});

	it("each name at least one test that npm test runs", () => {
		const unguarded = invariants.filter((invariant) => invariant.lists.npm.length === 0).map((invariant) => `${invariant.id}: names no test under "Tests (\`npm test\`):"`);
		assert.deepEqual(unguarded, []);
	});

	it("name only test files that exist", () => {
		const missing = invariants.flatMap((invariant) =>
			[...invariant.lists.npm, ...invariant.lists.launcher]
				.filter((file) => !fs.existsSync(path.join(ROOT, file)))
				.map((file) => `${invariant.id}: ${file} does not exist`));
		assert.deepEqual(missing, []);
	});

	it("list under npm test only files its globs in package.json run", () => {
		const globs = npmTestGlobs().map(globPattern);
		assert.notDeepEqual(globs, [], "package.json's test script names no test globs");
		const outside = invariants.flatMap((invariant) =>
			invariant.lists.npm
				.filter((file) => !globs.some((glob) => glob.test(file)))
				.map((file) => `${invariant.id}: ${file} is not run by npm test (${npmTestGlobs().join(" ")})`));
		assert.deepEqual(outside, []);
	});

	it("list under launcher tests only files CI's Launcher tests job runs", () => {
		const globs = launcherTestGlobs().map(globPattern);
		assert.notDeepEqual(globs, [], ".github/workflows/ci.yml's Launcher tests job names no test globs");
		const outside = invariants.flatMap((invariant) =>
			invariant.lists.launcher
				.filter((file) => !globs.some((glob) => glob.test(file)))
				.map((file) => `${invariant.id}: ${file} is not run by CI's Launcher tests (${launcherTestGlobs().join(" ")})`));
		assert.deepEqual(outside, []);
	});

	it("signed updates, remote access and user data each name a seeded fast-check property test", () => {
		const unproven = PROPERTY_TESTED.flatMap((id) => {
			const invariant = invariants.find((candidate) => candidate.id === id);
			if (!invariant) return [`${id}: missing from ${DOC}`];
			const seeded = invariant.lists.npm.filter((file) => fs.existsSync(path.join(ROOT, file)) && isSeededPropertyTest(file));
			return seeded.length > 0 ? [] : [`${id}: none of ${invariant.lists.npm.join(", ") || "its tests"} imports fast-check and calls fc.assert with a seed`];
		});
		assert.deepEqual(unproven, []);
	});
});
