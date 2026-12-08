import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, describe, it } from "node:test";
import { MESSAGE, createCommentRule, findComments, isOwned, pluginSdkSources } from "../scripts/lib/comment-rule.mjs";
import { PLUGIN_SDK_ENTRIES } from "../scripts/lib/plugin-sdk.mjs";

const REPO = path.resolve(import.meta.dirname, "..");
const CLI = path.join(REPO, "scripts", "check-comments.mjs");
const HOOK = path.join(REPO, "scripts", "comment-hook.mjs");
const temps: string[] = [];
after(() => { for (const dir of temps) fs.rmSync(dir, { recursive: true, force: true }); });

function tempDir(files: Record<string, string> = {}) {
	const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "lh-comment-rule-")));
	temps.push(dir);
	for (const [file, text] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
		fs.writeFileSync(path.join(dir, file), text);
	}
	return dir;
}

const plain = createCommentRule(tempDir());
const found = (file: string, text: string) => plain.violations(file, text).map((violation: { text: string }) => violation.text);

const MIT = "// Ported from T3 Code (github.com/pingdotgg/t3code) at abc1234. MIT License, Copyright (c) 2026 T3 Tools Inc. See THIRD_PARTY_NOTICES.md.";
const VENDORED = "// Vendored from T3 Code (github.com/pingdotgg/t3code), which vendors Project Nayuki's QR Code generator. MIT License, Copyright (c) 2026 T3 Tools Inc. and Copyright (c) Project Nayuki. See THIRD_PARTY_NOTICES.md.";

describe("allowed forms", () => {
	const cases: Array<[string, string]> = [
		["a.ts", "// @ts-expect-error\nconst a: number = \"x\";\n"],
		["a.ts", "const a = f(/* @ts-expect-error */ 1);\n"],
		["a.js", "//@ts-expect-error\nconst a = 1;\n"],
		["a.tsx", "export const A = () => <div>{/* @ts-expect-error */}<B x={1} /></div>;\n"],
		["a.ts", "const m = await import(/* turbopackIgnore: true */ name);\n"],
		["a.mjs", "const m = await import(/* webpackIgnore: true */ \"x\");\n"],
		["a.cjs", "module.exports = /*#__PURE__*/ make();\nconst b = /*@__PURE__*/ make();\n"],
		["a.tsx", "export const I = () => (\n\t// eslint-disable-next-line @next/next/no-img-element\n\t<img src=\"a\" />\n);\n"],
		["a.ts", "run(); // eslint-disable-line no-console\n"],
		["a.ts", "/* eslint-disable no-console, react-hooks/exhaustive-deps */\nrun();\n/* eslint-enable no-console */\n"],
		["a.ts", "/* eslint-disable\n  no-console,\n  no-debugger\n*/\nrun();\n"],
		["a.tsx", "/*\teslint-disable-next-line\n\t@next/next/no-img-element */\nrun();\n"],
		["a.js", "/* eslint-disable-next-line @typescript-eslint/no-explicit-any */\nrun();\n"],
		["a.ts", "#!/usr/bin/env node\nconsole.log(1);\n"],
		["a.ts", `${MIT}\nexport const a = 1;\n`],
		["a.ts", `${VENDORED}\nexport const a = 1;\n`],
		["a.mjs", `#!/usr/bin/env node\n${MIT}\nexport const a = 1;\n`],
		["a.js", "/** @param {number} [desktopRedirectPort] */\nexport function f(desktopRedirectPort) {}\n"],
		["a.cjs", "/**\n * @param {string} url\n * @param {{ size: number,\n *   name: string }} options\n * @param {number} options.size\n * @returns {Promise<{ ok: boolean }>}\n */\nmodule.exports = async (url, options) => ({ ok: true });\n"],
		["a.mjs", "/** @typedef {{ a: number }} Shape */\n/** @template T, U */\n/** @type {Shape} */\nexport const s = { a: 1 };\n/** @param {number} [x=1] @return {number} */\nexport const g = x => x;\n/** @template {string} K */\nexport const h = 1;\n"],
		["a.js", "/** @template [T=string] */\nexport class Box {}\n"],
		["a.cjs", "/** @param value {string} */\nmodule.exports = value => value;\n"],
		["a.js", "/**\n * @param {Object} options\n * @param {number} options.size\n * @param {Object[]} list\n * @param {string} list[].name\n */\nexport function f(options, list) {}\n"],
	];
	for (const [file, text] of cases) it(`${file}: ${JSON.stringify(text.slice(0, 50))}`, () => assert.deepEqual(found(file, text), []));
});

describe("every other comment fails", () => {
	const cases: Array<[string, string, string[]]> = [
		["a.ts", "// hello\nconst a = 1;\n", ["// hello"]],
		["a.ts", "const a = 1; // after code\n", ["// after code"]],
		["a.ts", "const a = 1; /* after code */ const b = 2;\n", ["/* after code */"]],
		["a.ts", "/*\n block\n*/\nconst a = 1;\n", ["/*\n block\n*/"]],
		["a.ts", "const a = 1;\n// at the end", ["// at the end"]],
		["a.ts", "const a = 1;\n/* at the end */\n", ["/* at the end */"]],
		["a.tsx", "export const A = () => <div>{/* inside jsx */}</div>;\n", ["/* inside jsx */"]],
		["a.tsx", "export const A = () => <div /* attribute */ className=\"x\" />;\n", ["/* attribute */"]],
		["a.jsx", "export const A = () => <div>{\n\t// line in jsx\n}</div>;\n", ["// line in jsx"]],
		["a.ts", "/** Prose doc on a type. */\nexport type A = string;\n", ["/** Prose doc on a type. */"]],
		["a.tsx", "/** Prose doc. */\nexport function A() { return null; }\n", ["/** Prose doc. */"]],
		["a.js", "/** Prose about f.\n * @param {number} x */\nexport function f(x) {}\n", ["/** Prose about f.\n * @param {number} x */"]],
		["a.mjs", "/** @param {number} x the value */\nexport function f(x) {}\n", ["/** @param {number} x the value */"]],
		["a.cjs", "/** @param {number} x - the value */\nmodule.exports = x => x;\n", ["/** @param {number} x - the value */"]],
		["a.js", "/** @returns {number} the count */\nexport const f = () => 1;\n", ["/** @returns {number} the count */"]],
		["a.js", "/** @type {number} @see other */\nexport const n = 1;\n", ["/** @type {number} @see other */"]],
		["a.js", "/** @type {Run this first} */\nexport const n = 1;\n", ["/** @type {Run this first} */"]],
		["a.mjs", "/** @template T the item type */\nexport class Box {}\n", ["/** @template T the item type */"]],
		["a.mjs", "/** @returns */\nexport const f = () => 1;\n", ["/** @returns */"]],
		["a.js", "/** @deprecated */\nexport const n = 1;\n", ["/** @deprecated */"]],
		["a.js", "/** @example f() */\nexport const n = 1;\n", ["/** @example f() */"]],
		["a.js", "/** */\nexport const n = 1;\n", ["/** */"]],
		["a.ts", "/** @param {number} x */\nexport function f(x: number) {}\n", ["/** @param {number} x */"]],
		["a.js", "/**\n * @param {Object} options\n * @param {number} options.size how many\n */\nexport function f(options) {}\n", ["/**\n * @param {Object} options\n * @param {number} options.size how many\n */"]],
		["a.cjs", "/**\n * @param {Object} options\n * @param {Object} options.inner\n * @param {number} options.inner.n deep prose\n */\nmodule.exports = o => o;\n", ["/**\n * @param {Object} options\n * @param {Object} options.inner\n * @param {number} options.inner.n deep prose\n */"]],
		["a.mjs", "/**\n * @typedef {Object} Shape\n * @property {number} a\n */\nexport const s = 1;\n", ["/**\n * @typedef {Object} Shape\n * @property {number} a\n */"]],
		["a.js", "/**\n * @typedef Shape\n * @property {number} a the width\n */\nexport const s = 1;\n", ["/**\n * @typedef Shape\n * @property {number} a the width\n */"]],
		["a.ts", "// @ts-expect-error: wrong type\nconst a: number = \"x\";\n", ["// @ts-expect-error: wrong type"]],
		["a.ts", "// @ts-expect-error because\nconst a: number = \"x\";\n", ["// @ts-expect-error because"]],
		["a.ts", "const a = f(/* @ts-expect-error why */ 1);\n", ["/* @ts-expect-error why */"]],
		["a.ts", "// @ts-ignore\nconst a: number = \"x\";\n", ["// @ts-ignore"]],
		["a.ts", "// @ts-nocheck\nconst a = 1;\n", ["// @ts-nocheck"]],
		["a.ts", "/// <reference types=\"node\" />\nconst a = 1;\n", ["/// <reference types=\"node\" />"]],
		["a.ts", "// eslint-disable-next-line\nrun();\n", ["// eslint-disable-next-line"]],
		["a.ts", "// eslint-disable-next-line no-console -- it is a script\nrun();\n", ["// eslint-disable-next-line no-console -- it is a script"]],
		["a.ts", "/* eslint-disable */\nrun();\n", ["/* eslint-disable */"]],
		["a.ts", "/* eslint-disable no-console -- reason */\nrun();\n", ["/* eslint-disable no-console -- reason */"]],
		["a.ts", "/* eslint-disable\n  no-console\n  -- reason\n*/\nrun();\n", ["/* eslint-disable\n  no-console\n  -- reason\n*/"]],
		["a.ts", "/* eslint-disable\n  no-console, -- */\nrun();\n", ["/* eslint-disable\n  no-console, -- */"]],
		["a.ts", "/* eslint-disable\n*/\nrun();\n", ["/* eslint-disable\n*/"]],
		["a.ts", "run(); /* eslint-disable-line\n no-console */\n", ["/* eslint-disable-line\n no-console */"]],
		["a.ts", "// eslint-disable no-console\nrun();\n", ["// eslint-disable no-console"]],
		["a.ts", "/* eslint no-console: off */\nrun();\n", ["/* eslint no-console: off */"]],
		["a.ts", "const m = await import(/* turbopackIgnore: false */ name);\n", ["/* turbopackIgnore: false */"]],
		["a.ts", "const m = await import(/* webpackChunkName: \"x\" */ name);\n", ["/* webpackChunkName: \"x\" */"]],
		["a.ts", `export const a = 1;\n\n${MIT}\n`, [MIT]],
		["a.ts", `${MIT}\n${MIT}\nexport const a = 1;\n`, [MIT]],
		["a.ts", `\n${MIT}\nexport const a = 1;\n`, [MIT]],
		["a.ts", "// Ported from somewhere. MIT License.\nexport const a = 1;\n", ["// Ported from somewhere. MIT License."]],
		["a.ts", `${MIT} More text.\nexport const a = 1;\n`, [`${MIT} More text.`]],
		["a.css", "a { color: red; } /* why */\n", ["/* why */"]],
		["a.css", "/* turbopackIgnore: true */\na { color: red; }\n", ["/* turbopackIgnore: true */"]],
		["a.css", `${MIT.replace("//", "/*")} */\na { color: red; }\n`, [`${MIT.replace("//", "/*")} */`]],
		["a.css", "a { color: red; }\n/* unterminated", ["/* unterminated"]],
		["a.css", ".isn\\'t-ready /* state */ { color: red; }\n", ["/* state */"]],
		["a.css", ".a\\\"b /* one */ { content: \"/* no */\"; } /* two */\n", ["/* one */", "/* two */"]],
		["a.css", "a { background: URL( \"x/*y\" ); } /* after a quoted url */\n", ["/* after a quoted url */"]],
		["a.css", "a { background: myurl(/*x*/); }\n", ["/*x*/"]],
	];
	for (const [file, text, expected] of cases) it(`${file}: ${JSON.stringify(text.slice(0, 50))}`, () => assert.deepEqual(found(file, text), expected));

	it("reports where each comment starts", () => {
		const violations = plain.violations("src/a.ts", "const a = 1;\n\tconst b = 2; // here\n");
		assert.deepEqual(violations.map((violation: { file: string; line: number; column: number }) => [violation.file, violation.line, violation.column]), [["src/a.ts", 2, 15]]);
	});
});

describe("text that only looks like a comment", () => {
	it("is not a comment inside strings, templates and regexes", () => {
		const text = "const s = \"// not\";\nconst t = '/* not */';\nconst u = `http://x ${s} /* not */ // not`;\nconst r = /\\/\\/|\\/\\*/g;\nconst v = `${`// nested`}`;\n";
		for (const file of ["a.ts", "a.tsx", "a.js", "a.mjs", "a.cjs"]) assert.deepEqual(found(file, text), [], file);
	});
	it("is not a comment in JSX text or attributes", () => {
		assert.deepEqual(found("a.tsx", "export const A = () => <p title=\"// no\">see http://x and /* this */ and // that</p>;\n"), []);
		assert.deepEqual(found("a.jsx", "export const A = () => <p>\n\t// shown as text\n</p>;\n"), []);
	});
	it("is not a comment inside a CSS string", () => {
		assert.deepEqual(found("a.css", "a::before { content: \"/* no */\"; background: url('//x/*y'); }\n"), []);
	});
	it("is not a comment inside an unquoted CSS url", () => {
		assert.deepEqual(found("a.css", "a { background: url(/assets/*icon.svg); mask: url( a/*b\\)c ); }\n.b { color: red; }\n"), []);
	});
	it("does not count a shebang", () => {
		assert.deepEqual(findComments("a.mjs", "#!/usr/bin/env node\nexport {};\n"), []);
	});
});

describe("plugin SDK doc comments", () => {
	const root = tempDir({
		"tsconfig.json": JSON.stringify({ compilerOptions: { module: "esnext", moduleResolution: "bundler", allowImportingTsExtensions: true, noEmit: true, paths: { "@/*": ["./*"] } } }),
		"src/core/plugins.ts": [
			"import type { Shape } from \"./contracts/shape.ts\";",
			"/** The API. */",
			"export interface Api {",
			"\t/** A method. */",
			"\trun(options: {",
			"\t\t/** A property in an inline parameter type. */",
			"\t\tfooter: string;",
			"\t}): Shape;",
			"\t/** A call signature. */",
			"\t(value: string): void;",
			"\t/** An index signature. */",
			"\t[key: number]: unknown;",
			"}",
			"/** Prose on an unexported helper. */",
			"function helper(): void {",
			"\t/** Inside a function body. */",
			"\tconst x = 1;",
			"\tvoid x;",
			"}",
			"/** An exported function no public type uses. */",
			"export function exported(): void { helper(); }",
			"/** A constant. */",
			"export const limit = 1;",
			"/** Not attached to a declaration. */",
			"helper();",
			"/** At the end. */",
			"",
		].join("\n"),
		"src/core/contracts/shape.ts": "import type { Deep } from \"../deep.ts\";\n/** A shape. */\nexport type Shape = {\n\t/** Width. */\n\twidth: number;\n\tdeep: Deep; /** Trailing, so not attached. */\n\tside: { /** Inline, so not attached. */ size: number };\n\tnested: {\n\t\t/** A nested member. */\n\t\tsize: number;\n\t};\n};\n",
		"src/core/deep.ts": "import type { Aliased } from \"@/src/core/aliased.ts\";\n/** An enum. */\nexport enum Deep {\n\t/** An enum member. */\n\tA,\n}\n/** A class. */\nexport class Box {\n\t/** A field. */\n\tsize = 1;\n}\nexport type Unused = Aliased;\n",
		"src/core/aliased.ts": "export type Aliased = string;\n",
		"src/other.ts": "/** Not part of the SDK. */\nexport type Other = string;\n",
	});
	const rule = createCommentRule(root);
	const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");
	const check = (file: string, text = read(file)) => rule.violations(file, text).map((violation: { text: string }) => violation.text);

	it("follows relative and aliased imports from the SDK entries", () => {
		assert.deepEqual([...pluginSdkSources(root)].sort(), ["src/core/aliased.ts", "src/core/contracts/shape.ts", "src/core/deep.ts", "src/core/plugins.ts"]);
	});
	it("passes only the doc comments the API reference prints", () => {
		assert.deepEqual(check("src/core/plugins.ts"), ["/** Prose on an unexported helper. */", "/** Inside a function body. */", "/** An exported function no public type uses. */", "/** A constant. */", "/** Not attached to a declaration. */", "/** At the end. */"]);
		assert.deepEqual(check("src/core/contracts/shape.ts"), ["/** Trailing, so not attached. */", "/** Inline, so not attached. */"]);
		assert.deepEqual(check("src/core/deep.ts"), ["/** An enum member. */", "/** A class. */", "/** A field. */"]);
	});
	it("checks the text it is given, not the file on disk", () => {
		const shape = read("src/core/contracts/shape.ts");
		assert.deepEqual(check("src/core/contracts/shape.ts", shape.replace("\twidth: number;\n", "\twidth: number;\n\t/** Height. */\n\theight: number;\n")), ["/** Trailing, so not attached. */", "/** Inline, so not attached. */"]);
		assert.deepEqual(check("src/core/contracts/shape.ts", shape + "/** Prose on a local helper. */\nfunction local() {}\nvoid local;\n"), ["/** Trailing, so not attached. */", "/** Inline, so not attached. */", "/** Prose on a local helper. */"]);
		assert.deepEqual(check("src/core/contracts/shape.ts", shape.replace("/** Width. */", "/** Width, renamed. */").replace("width:", "breadth:")), ["/** Trailing, so not attached. */", "/** Inline, so not attached. */"]);
		assert.deepEqual(check("src/core/contracts/shape.ts", shape.replace("export type Shape", "type Shape").replace("/** A shape. */", "/** A shape. */\nexport type Public = string;")), ["/** A shape. */", "/** Width. */", "/** Trailing, so not attached. */", "/** Inline, so not attached. */", "/** A nested member. */"]);
	});
	it("keys a doc by its enclosing declaration and member path, and passes nested docs only where the reference prints them", () => {
		const sdk = tempDir({
			"src/core/plugins.ts": [
				"export interface PluginManifest {",
				"\t/** Unique id. */",
				"\tid: string;",
				"\tonPick?: ((e: {",
				"\t\t/** The chosen id. */",
				"\t\tid: string;",
				"\t}) => void) | undefined;",
				"\tbox: Promise<{",
				"\t\t/** In a type argument. */",
				"\t\tv: number;",
				"\t}>;",
				"\trun(x: {",
				"\t\t/** In a parameter type. */",
				"\t\tw: number;",
				"\t} | null): void;",
				"\thandler: Handler;",
				"}",
				"export type Handler = (e: {",
				"\t/** In a function type alias. */",
				"\tid: string;",
				"}) => void;",
				"interface HostRecord {",
				"\t/** Unique id. */",
				"\tid: string;",
				"}",
				"export function host(record: HostRecord): void { void record; }",
				"",
			].join("\n"),
		});
		const violations = createCommentRule(sdk).violations("src/core/plugins.ts", fs.readFileSync(path.join(sdk, "src/core/plugins.ts"), "utf8"));
		assert.deepEqual(violations.map((violation: { line: number; text: string }) => [violation.line, violation.text]), [[5, "/** The chosen id. */"], [9, "/** In a type argument. */"], [19, "/** In a function type alias. */"], [23, "/** Unique id. */"]]);
	});
	it("fails the same doc comment in a file outside the SDK", () => {
		assert.deepEqual(check("src/other.ts"), ["/** Not part of the SDK. */"]);
	});
	it("passes every doc comment in the repo's own SDK sources", () => {
		const repoRule = createCommentRule(REPO);
		for (const file of pluginSdkSources(REPO)) assert.deepEqual(repoRule.violations(file, fs.readFileSync(path.join(REPO, file), "utf8")), [], file);
	});
	it("fails a prose doc on a helper the API reference does not print, in the repo's SDK sources", () => {
		const repoRule = createCommentRule(REPO);
		const phases = fs.readFileSync(path.join(REPO, "src/core/phases.ts"), "utf8");
		assert.ok(phases.includes("export function phaseAt3("));
		assert.deepEqual(repoRule.violations("src/core/phases.ts", phases.replace("export function phaseAt3(", "/** Prose on phaseAt3. */\nexport function phaseAt3(")).map((violation: { text: string }) => violation.text), ["/** Prose on phaseAt3. */"]);
	});
	it("takes its entries from the list scripts/build-plugin-types.mjs builds the SDK from", () => {
		const out = tempDir();
		const build = spawnSync(process.execPath, [path.join(REPO, "scripts", "build-plugin-types.mjs"), out], { cwd: REPO, encoding: "utf8", timeout: 120_000 });
		assert.equal(build.status, 0, build.stderr);
		assert.equal(fs.readFileSync(path.join(out, "index.d.ts"), "utf8"), PLUGIN_SDK_ENTRIES.map(entry => `export type * from "./${entry}";\n`).join(""));
		const emitted = (fs.readdirSync(out, { recursive: true }) as string[]).map(file => file.replaceAll(path.sep, "/")).filter(file => file.endsWith(".d.ts") && file !== "index.d.ts").sort();
		assert.deepEqual(emitted, [...pluginSdkSources(REPO)].map(file => file.replace(/\.ts$/, ".d.ts")).sort());
	});
});

describe("owned files", () => {
	it("covers the repo's TS, JS and CSS and leaves out vendored, generated and .github files", () => {
		for (const file of ["src/a.ts", "components/a.tsx", "public/sw.js", "tests/e2e/steps/a.ts", "plugins/rich-code-blocks/src/vendor.d.ts", "electron/main.cjs", "selfhost/src/lh.ts", "app/globals.css", "scripts/a.mjs", "a.mts", "a.cts", "a.jsx"]) assert.ok(isOwned(file), file);
		for (const file of ["README.md", "lefthook.yml", "node_modules/x/a.js", "plugins/a/node_modules/b.js", "src/vendor/a.js", "dist/a.js", "plugins/a/.sdk/index.d.ts", "next-env.d.ts", ".github/scripts/a.cjs", "../outside.ts", "/abs/a.ts"]) assert.ok(!isOwned(file), file);
	});
});

function git(cwd: string, ...args: string[]) {
	const result = spawnSync("git", args, { cwd, encoding: "utf8" });
	assert.equal(result.status, 0, result.stderr);
}

describe("check-comments CLI", () => {
	const repo = tempDir({ "src/bad.ts": "// hello\nexport const a = 1;\n", "src/good.ts": "export const b = 1;\n", "notes.md": "// not code\n" });
	git(repo, "init", "-q");
	git(repo, "add", ".");
	const run = (...args: string[]) => spawnSync(process.execPath, [CLI, ...args], { cwd: repo, encoding: "utf8" });

	it("prints each violation with the message and fails", () => {
		const result = run();
		assert.equal(result.status, 1);
		assert.equal(result.stdout, `src/bad.ts:1:1 "// hello" ${MESSAGE}\n2 files checked, 1 violation\n`);
	});
	it("checks only the owned files it is given", () => {
		const result = run("src/good.ts", "notes.md");
		assert.equal(result.status, 0);
		assert.equal(result.stdout, "1 file checked, 0 violations\n");
	});
	it("checks the staged content with --staged", () => {
		fs.writeFileSync(path.join(repo, "src/good.ts"), "export const b = 1; // only in the worktree\n");
		assert.equal(run("--staged", "src/good.ts").status, 0);
		assert.equal(run("src/good.ts").status, 1);
		git(repo, "add", "src/good.ts");
		fs.writeFileSync(path.join(repo, "src/good.ts"), "export const b = 1;\n");
		const staged = run("--staged", "src/good.ts");
		assert.equal(staged.status, 1);
		assert.match(staged.stdout, /src\/good\.ts:1:21 "\/\/ only in the worktree" Comments are banned/);
		assert.equal(run("src/good.ts").status, 0);
	});
	it("reads a staged file whose name holds a newline", () => {
		const file = "src/new\nline.ts";
		fs.writeFileSync(path.join(repo, file), "// staged\nexport const c = 1;\n");
		git(repo, "add", "--", file);
		fs.writeFileSync(path.join(repo, file), "export const c = 1;\n");
		const result = run("--staged", file);
		assert.equal(result.status, 1, result.stderr);
		assert.match(result.stdout, /"\/\/ staged" Comments are banned[^]*1 file checked, 1 violation\n$/);
		git(repo, "rm", "-q", "--cached", "-f", "--", file);
		fs.rmSync(path.join(repo, file));
	});
	it("rejects unknown options", () => {
		const result = run("--no-verify");
		assert.equal(result.status, 2);
	});
	it("checks untracked files git does not ignore, and skips ignored files and files deleted from the worktree", () => {
		const files = { ".gitignore": "generated/\n", "src/untracked.ts": "// untracked\nexport const d = 1;\n", "generated/a.ts": "// generated\nexport const e = 1;\n" };
		for (const [file, text] of Object.entries(files)) {
			fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
			fs.writeFileSync(path.join(repo, file), text);
		}
		const good = fs.readFileSync(path.join(repo, "src/good.ts"), "utf8");
		fs.rmSync(path.join(repo, "src/good.ts"));
		try {
			const result = run();
			assert.equal(result.status, 1, result.stderr);
			assert.deepEqual(result.stdout.split("\n").sort(), ["", "2 files checked, 2 violations", `src/bad.ts:1:1 "// hello" ${MESSAGE}`, `src/untracked.ts:1:1 "// untracked" ${MESSAGE}`]);
		} finally {
			fs.writeFileSync(path.join(repo, "src/good.ts"), good);
			for (const file of Object.keys(files)) fs.rmSync(path.join(repo, file));
		}
	});
	it("takes every argument after -- as a path, as lefthook passes staged files", () => {
		assert.match(fs.readFileSync(path.join(REPO, "lefthook.yml"), "utf8"), /run: node scripts\/check-comments\.mjs --staged -- \{staged_files\}/);
		fs.writeFileSync(path.join(repo, "-x.ts"), "// dash\nexport const f = 1;\n");
		git(repo, "add", "--", "-x.ts");
		try {
			assert.equal(run("--staged", "-x.ts").status, 2);
			const result = run("--staged", "--", "-x.ts");
			assert.equal(result.status, 1, result.stderr);
			assert.equal(result.stdout, `-x.ts:1:1 "// dash" ${MESSAGE}\n1 file checked, 1 violation\n`);
		} finally {
			git(repo, "rm", "-q", "--cached", "-f", "--", "-x.ts");
			fs.rmSync(path.join(repo, "-x.ts"));
		}
	});
});

describe("Claude Code hook", () => {
	const project = tempDir({ "src/a.ts": "export const a = 1;\n", "src/old.ts": "// already here\nexport const b = 1;\n", "README.md": "text\n" });
	const original = fs.readFileSync(path.join(project, "src/a.ts"), "utf8");
	const hook = (tool_name: string, tool_input: Record<string, unknown>) => spawnSync(process.execPath, [HOOK], { input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name, tool_input }), env: { ...process.env, CLAUDE_PROJECT_DIR: project }, encoding: "utf8" });

	it("blocks an Edit that adds a comment and leaves the file as it was", () => {
		const result = hook("Edit", { file_path: path.join(project, "src/a.ts"), old_string: "export const a = 1;", new_string: "// why\nexport const a = 1;" });
		assert.equal(result.status, 2);
		assert.equal(result.stderr.split("\n")[0], MESSAGE);
		assert.equal(fs.readFileSync(path.join(project, "src/a.ts"), "utf8"), original);
	});
	it("allows an Edit that adds no comment", () => {
		const result = hook("Edit", { file_path: path.join(project, "src/a.ts"), old_string: "= 1", new_string: "= \"// a string\"" });
		assert.equal(result.status, 0, result.stderr);
	});
	it("allows an edit to a file with an old comment when it adds none", () => {
		assert.equal(hook("Edit", { file_path: path.join(project, "src/old.ts"), old_string: "b = 1", new_string: "b = 2" }).status, 0);
		assert.equal(hook("Edit", { file_path: path.join(project, "src/old.ts"), old_string: "b = 1;", new_string: "b = 1; // and another" }).status, 2);
	});
	it("applies replace_all and every edit of a MultiEdit", () => {
		assert.equal(hook("MultiEdit", { file_path: path.join(project, "src/a.ts"), edits: [{ old_string: "a = 1", new_string: "a = 2" }, { old_string: "a = 2;", new_string: "a = 2; /* note */" }] }).status, 2);
		assert.equal(hook("Edit", { file_path: path.join(project, "src/a.ts"), old_string: "1", new_string: "2", replace_all: true }).status, 0);
	});
	it("checks a Write of a new file", () => {
		assert.equal(hook("Write", { file_path: path.join(project, "src/new.ts"), content: "/** Doc. */\nexport const c = 1;\n" }).status, 2);
		assert.equal(hook("Write", { file_path: path.join(project, "src/new.ts"), content: "export const c = 1;\n" }).status, 0);
		assert.equal(hook("Write", { file_path: path.join(project, "src/new.css"), content: "a { color: red; } /* x */\n" }).status, 2);
	});
	it("skips files the rule does not own and files outside the project", () => {
		assert.equal(hook("Write", { file_path: path.join(project, "README.md"), content: "// fine\n" }).status, 0);
		assert.equal(hook("Write", { file_path: path.join(os.tmpdir(), "outside-project.ts"), content: "// fine\n" }).status, 0);
		assert.equal(hook("Read", { file_path: path.join(project, "src/a.ts") }).status, 0);
	});
	it("matches old_string the way the Edit tool does, curly quotes included, and lets an edit that matches nothing through", () => {
		const file = path.join(project, "src/dialog.tsx");
		fs.writeFileSync(file, "export const D = () => <p>Deletes everything inside \u2014 the sessions\u2019 messages.</p>;\n");
		assert.equal(hook("Edit", { file_path: file, old_string: "inside \u2014 the sessions' messages", new_string: "inside (http://example.com) \u2014 the sessions' messages" }).status, 0);
		assert.equal(hook("Edit", { file_path: file, old_string: "the sessions' messages.</p>;", new_string: "the sessions' messages.</p>; // why" }).status, 2);
		assert.equal(hook("Edit", { file_path: file, old_string: "text that is not in the file", new_string: "// why" }).status, 0);
		assert.equal(hook("MultiEdit", { file_path: file, edits: [{ old_string: "Deletes", new_string: "Removes" }, { old_string: "Deletes everything", new_string: "// why" }] }).status, 0);
	});
	it("checks new_string as the Edit tool writes it, with the file's curly quotes", () => {
		const file = path.join(project, "src/quote.ts");
		fs.writeFileSync(file, "export const s = \u2018a\u2019;\n");
		assert.equal(hook("Edit", { file_path: file, old_string: "'a';", new_string: "'a' + '//';" }).status, 2);
		assert.equal(hook("Edit", { file_path: file, old_string: "\u2018a\u2019;", new_string: "'a' + '//';" }).status, 0);
	});
	it("skips files git ignores, and checks them when git cannot say", () => {
		const repo = tempDir({ ".gitignore": "/core-plugins/\n", "src/a.ts": "export const a = 1;\n" });
		git(repo, "init", "-q");
		const run = (file: string) => spawnSync(process.execPath, [HOOK], { input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Write", tool_input: { file_path: path.join(repo, file), content: "// generated\nexport const x = 1;\n" } }), env: { ...process.env, CLAUDE_PROJECT_DIR: repo }, encoding: "utf8" });
		assert.equal(run("core-plugins/x/a.ts").status, 0);
		assert.equal(run("src/b.ts").status, 2);
		assert.equal(hook("Write", { file_path: path.join(project, "core-plugins/x/a.ts"), content: "// generated\n" }).status, 2);
	});
	it("fails open with exit 1, never 2, when it cannot read the event", () => {
		const result = spawnSync(process.execPath, [HOOK], { input: "not json", env: { ...process.env, CLAUDE_PROJECT_DIR: project }, encoding: "utf8" });
		assert.equal(result.status, 1);
	});
	it("blocks a write to an owned file when the comment check cannot load, and only then", () => {
		const copy = tempDir();
		for (const file of ["scripts/comment-hook.mjs", "scripts/lib/comment-scope.mjs", "scripts/lib/comment-rule.mjs", "scripts/lib/plugin-sdk.mjs"]) {
			fs.mkdirSync(path.dirname(path.join(copy, file)), { recursive: true });
			fs.copyFileSync(path.join(REPO, file), path.join(copy, file));
		}
		const env = { ...process.env, CLAUDE_PROJECT_DIR: project, NODE_PATH: "" };
		const run = (input: string) => spawnSync(process.execPath, [path.join(copy, "scripts/comment-hook.mjs")], { cwd: copy, input, env, encoding: "utf8" });
		const event = (tool_name: string, tool_input: Record<string, unknown>) => JSON.stringify({ hook_event_name: "PreToolUse", tool_name, tool_input });
		const owned = run(event("Edit", { file_path: path.join(project, "src/a.ts"), old_string: "= 1", new_string: "= 2" }));
		assert.equal(owned.status, 2);
		const [first, second] = owned.stderr.split("\n");
		assert.equal(first, MESSAGE);
		assert.match(second!, /comment check could not run.*npm ci/);
		assert.equal(run(event("Write", { file_path: path.join(project, "README.md"), content: "// fine\n" })).status, 0);
		assert.equal(run(event("Write", { file_path: path.join(os.tmpdir(), "outside-project.ts"), content: "// fine\n" })).status, 0);
		assert.equal(run(event("Read", { file_path: path.join(project, "src/a.ts") })).status, 0);
		assert.equal(run("not json").status, 1);
	});
});
