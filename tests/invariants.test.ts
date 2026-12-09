import assert from "node:assert/strict";
import * as fs from "node:fs";
import { createRequire } from "node:module";
import * as path from "node:path";
import { describe, it } from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const yaml = require("js-yaml") as { load(source: string): unknown };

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
		const [heading = "", ...body] = section.split(/\r?\n/);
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

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);

function launcherTestGlobs(): string[] {
	const ci = yaml.load(read(".github/workflows/ci.yml"));
	const jobs = isRecord(ci) && isRecord(ci.jobs) ? Object.values(ci.jobs) : [];
	const job = jobs.find((candidate) => isRecord(candidate) && candidate.name === "Launcher tests");
	const steps = isRecord(job) && Array.isArray(job.steps) ? job.steps : [];
	return steps.flatMap((step) => {
		const command = isRecord(step) && typeof step.run === "string" ? /^node --test (.+)$/.exec(step.run.trim())?.[1] : undefined;
		return command ? command.split(/\s+/).filter((token) => token.includes("*")) : [];
	});
}

function ciTestGlobs(): string[] {
	const ci = yaml.load(read(".github/workflows/ci.yml"));
	const jobs = isRecord(ci) && isRecord(ci.jobs) ? Object.values(ci.jobs) : [];
	return jobs.flatMap((job) => isRecord(job) && Array.isArray(job.steps) ? job.steps : []).flatMap((step) => {
		if (!isRecord(step) || step.name !== "Test" || typeof step.run !== "string") return [];
		return step.run.trim().split(/\s+/).filter((token) => token.includes("*") && !token.startsWith("-"));
	});
}

const TEST_CALLS = new Set(["it", "test", "describe", "suite"]);
const SKIPPING = new Set(["skip", "todo"]);

const isStaticSkip = (value: ts.Expression) =>
	value.kind === ts.SyntaxKind.TrueKeyword || (ts.isStringLiteralLike(value) && value.text !== "");

function isSkippedTest(node: ts.Node): boolean {
	if (!ts.isCallExpression(node)) return false;
	const callee = node.expression;
	if (ts.isPropertyAccessExpression(callee)) {
		return ts.isIdentifier(callee.expression) && TEST_CALLS.has(callee.expression.text) && SKIPPING.has(callee.name.text);
	}
	return ts.isIdentifier(callee) && TEST_CALLS.has(callee.text) && node.arguments.some((argument) =>
		ts.isObjectLiteralExpression(argument) && argument.properties.some((property) =>
			ts.isPropertyAssignment(property) && ts.isIdentifier(property.name) && SKIPPING.has(property.name.text)
			&& isStaticSkip(property.initializer)));
}

const isNumber = (node: ts.Expression) =>
	ts.isNumericLiteral(node) || (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(node.operand));

function hasNumericSeed(call: ts.CallExpression): boolean {
	const options = call.arguments[1];
	return options !== undefined && ts.isObjectLiteralExpression(options) && options.properties.some((property) =>
		ts.isPropertyAssignment(property) && ts.isIdentifier(property.name) && property.name.text === "seed" && isNumber(property.initializer));
}

function isSeededPropertySource(text: string): boolean {
	const source = ts.createSourceFile("property.test.ts", text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
	const importsFastCheck = source.statements.some((statement) =>
		ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier) && statement.moduleSpecifier.text === "fast-check");
	const calls: ts.CallExpression[] = [];
	const visit = (node: ts.Node): void => {
		if (isSkippedTest(node)) return;
		if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && ts.isIdentifier(node.expression.expression)
			&& node.expression.expression.text === "fc" && node.expression.name.text === "assert") calls.push(node);
		ts.forEachChild(node, visit);
	};
	visit(source);
	return importsFastCheck && calls.length > 0 && calls.every(hasNumericSeed);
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

	it("rely on npm test globs that CI's Test step runs as they are", () => {
		assert.deepEqual(ciTestGlobs(), npmTestGlobs());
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
			const seeded = invariant.lists.npm.filter((file) => fs.existsSync(path.join(ROOT, file)) && isSeededPropertySource(read(file)));
			return seeded.length > 0 ? [] : [`${id}: none of ${invariant.lists.npm.join(", ") || "its tests"} imports fast-check and calls fc.assert with a seed`];
		});
		assert.deepEqual(unproven, []);
	});
});

describe("the invariants parser", () => {
	it("reads the doc the same with CRLF line endings", () => {
		const lf = read(DOC).replace(/\r\n/g, "\n");
		const crlf = parseInvariants(lf.replace(/\n/g, "\r\n"));
		assert.deepEqual(crlf.map((invariant) => invariant.id), IDS);
		assert.deepEqual(crlf.flatMap((invariant) => invariant.problems), []);
		assert.deepEqual(crlf, parseInvariants(lf));
	});
});

describe("the seed check", () => {
	it("counts only a numeric seed in fc.assert's options, never one in a generator, a string or a statically skipped test", () => {
		const header = 'import fc from "fast-check";\n';
		const cases: [string, boolean][] = [
			[`${header}fc.assert(fc.property(fc.nat(), () => true), { seed: 4601, numRuns: 10 });\n`, true],
			[`${header}await fc.assert(fc.asyncProperty(fc.record({ seed: fc.nat() }), async () => {}), { seed: -7 });\n`, true],
			[`${header}fc.assert(fc.property(fc.record({ seed: fc.constant(1) }), () => true));\n`, false],
			[`${header}fc.assert(fc.property(fc.nat(), () => true), { numRuns: 10, examples: [], path: "seed: 1" });\n`, false],
			[`${header}fc.assert(fc.property(fc.nat(), () => true), { seed: Date.now() });\n`, false],
			[`${header}fc.assert(fc.property(fc.nat(), () => true), { seed: 1 });\nfc.assert(fc.property(fc.nat(), () => true));\n`, false],
			["fc.assert(fc.property(fc.nat(), () => true), { seed: 1 });\n", false],
			[`${header}it.skip("x", () => fc.assert(fc.property(fc.nat(), () => true), { seed: 1 }));\n`, false],
			[`${header}describe.skip("x", () => { it("y", () => fc.assert(fc.property(fc.nat(), () => true), { seed: 1 })); });\n`, false],
			[`${header}test.todo("x", () => fc.assert(fc.property(fc.nat(), () => true), { seed: 1 }));\n`, false],
			[`${header}it("x", { skip: "later" }, () => fc.assert(fc.property(fc.nat(), () => true), { seed: 1 }));\n`, false],
			[`${header}describe("x", { todo: true }, () => { it("y", () => fc.assert(fc.property(fc.nat(), () => true), { seed: 1 })); });\n`, false],
			[`${header}it("x", { skip: false }, () => fc.assert(fc.property(fc.nat(), () => true), { seed: 1 }));\n`, true],
			[`${header}it("x", { skip: \`later\` }, () => fc.assert(fc.property(fc.nat(), () => true), { seed: 1 }));\n`, false],
			[`${header}fc.assert(fc.property(fc.nat(), () => true), { seed: 1 });\nit("x", { skip: "" }, () => fc.assert(fc.property(fc.nat(), () => true)));\n`, false],
			[`${header}fc.assert(fc.property(fc.nat(), () => true), { seed: 1 });\nit("x", { skip: process.platform === "win32" }, () => fc.assert(fc.property(fc.nat(), () => true)));\n`, false],
			[`${header}fc.assert(fc.property(fc.nat(), () => true), { seed: 1 });\ndescribe("x", { todo: process.env.CI !== undefined }, () => { it("y", () => fc.assert(fc.property(fc.nat(), () => true))); });\n`, false],
			[`${header}it("x", { skip: process.platform === "win32" }, () => fc.assert(fc.property(fc.nat(), () => true), { seed: 1 }));\n`, true],
		];
		assert.deepEqual(cases.map(([source]) => isSeededPropertySource(source)), cases.map(([, seeded]) => seeded));
	});
});
