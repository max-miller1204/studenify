import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, it } from "node:test";
import tsParser from "@typescript-eslint/parser";
import { ESLint, RuleTester } from "eslint";
import studenify, { BROWSER_IMPORT_MESSAGE, EXACT_ASSERTIONS_MESSAGE, NO_JSON_CAST_MESSAGE } from "../eslint-rules/index.mjs";

const REPO = path.resolve(import.meta.dirname, "..");
const BROWSER_IMPORT =
	"Browser code and the plugin SDK sources can't import server, agent or store modules, or react-dom/client. Move the shared part into src/core or go through an API route: these files ship to the browser and the SDK, so a server import leaks Node code or data into them.";
const EXACT_ASSERTIONS =
	"Assert the exact value (assert.equal, deepEqual or match) instead of assert.ok(x.includes(...)). A substring check still passes on wrong output, so it guards no behavior.";
const NO_JSON_CAST =
	"Don't cast await res.json() or JSON.parse(...) to a type. Read it as unknown and parse it with a reader or schema: the data comes from outside, and a cast hides malformed input.";

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester({ languageOptions: { parser: tsParser, ecmaVersion: "latest", sourceType: "module" } });
const exactAssertionsRule = studenify.rules["exact-assertions"]!;
const noJsonCastRule = studenify.rules["no-json-cast"]!;
const noReactDomClientRule = studenify.rules["no-react-dom-client"]!;
const strict = 'import assert from "node:assert/strict";\n';
const loose = 'import assert from "node:assert";\n';
const exact = [{ message: EXACT_ASSERTIONS }];
const cast = [{ message: NO_JSON_CAST }];
const browser = [{ message: BROWSER_IMPORT }];

describe("the plugin's messages", () => {
	it("are the owner's text", () => {
		assert.equal(BROWSER_IMPORT_MESSAGE, BROWSER_IMPORT);
		assert.equal(EXACT_ASSERTIONS_MESSAGE, EXACT_ASSERTIONS);
		assert.equal(NO_JSON_CAST_MESSAGE, NO_JSON_CAST);
	});
});

tester.run("studenify/exact-assertions", exactAssertionsRule, {
	valid: [
		`${strict}assert.equal(html, "<p>x</p>");`,
		`${strict}assert.match(html, /power rule/);`,
		`${strict}assert.ok(!html.includes("secret"));`,
		`${strict}assert.ok(list.length > 0);`,
		`${strict}assert.ok(ready);`,
		`${strict}assert.equal(list.includes("a"), false);`,
		`${strict}assert.equal(false, list.includes("a"));`,
		`${strict}assert.ok(list.every(item => item.done));`,
		`${strict}assert.ok(!a.includes(b) && !c.includes(d));`,
		`${strict}assert.ok(a.includes(b) ?? c);`,
		`${strict}assert.ok(list.indexOf("a") === -1);`,
		`${strict}assert.ok(list.indexOf("a") > 0);`,
		`${strict}assert.ok(list.indexOf("a") < 0);`,
		`${strict}assert.ok(list.includes("a") === false);`,
		`${strict}assert.ok(list.includes("a") !== true);`,
		`${strict}assert.ok(["admin", "owner"].includes(role));`,
		`${strict}assert.ok(["admin", "owner"].indexOf(role) !== -1);`,
		`${strict}assert.equal(["admin", "owner"].includes(role), true);`,
		`${strict}assert.ok([1, -1, true, null, \`a\`].includes(value));`,
		`${strict}assert.ok([].includes(value));`,
		`${strict}assert.ok(shards.has(provider));`,
		`${strict}assert.deepEqual(true, x.has(y));`,
		`${strict}assert.equal(seen.has(id), true);`,
		`${strict}function check(assert: { ok(value: unknown): void }) { assert.ok(list.includes("a")); }`,
		`${strict}const run = (ok: (value: unknown) => void) => ok(list.includes("a"));`,
		'test("x", t => { t.assert.ok(ready); t.assert.equal(list.includes("a"), false); });',
		'test("x", t => { t.assert(list.includes("a")); });',
		'test("x", t => { t.assert.ok(html.includes("katex")); });',
		'test("x", async context => { context.assert.equal(true, html.includes("katex")); });',
		'suite.ctx.assert.ok(html.includes("katex"));',
		`${strict}helpers.assert.ok(html.includes("katex"));`,
		'function assert(condition: boolean) { if (!condition) throw new Error("no"); }\nassert(list.includes("a"));',
		'import assert from "./my-assert.ts";\nassert.ok(list.includes("a"));',
		'assert.ok(list.includes("a"));',
	],
	invalid: [
		{ code: `${strict}assert.ok(html.includes("katex"));`, errors: exact },
		{ code: `${strict}assert.ok(html.includes("katex"), "math renders");`, errors: exact },
		{ code: `${strict}assert(document.body.textContent?.includes("Waiting"));`, errors: exact },
		{ code: `${strict}assert.ok((html.includes("a")));`, errors: exact },
		{ code: `${strict}assert.ok(models.some(model => model.id === "x"));`, errors: exact },
		{ code: `${strict}assert.ok(file.startsWith(home));`, errors: exact },
		{ code: `${strict}assert.ok(name.endsWith(".md"));`, errors: exact },
		{ code: `${strict}assert.ok(row!.className.split(" ").includes("grid"));`, errors: exact },
		{ code: 'import assert from "node:assert";\nassert.ok(a.includes(b));', errors: exact },
		{ code: 'import { strict as check } from "node:assert";\ncheck.ok(a.includes(b));\ncheck(a.includes(b));', errors: [...exact, ...exact] },
		{ code: 'import { ok } from "node:assert/strict";\nok(a.includes(b));', errors: exact },
		{ code: 'import * as assert from "node:assert";\nassert.strict.ok(a.includes(b));', errors: exact },
		{ code: 'const assert = require("node:assert/strict");\nassert.ok(a.includes(b));', errors: exact },
		{ code: 'const { ok } = require("assert");\nok(a.includes(b));', errors: exact },
		{ code: `${strict}assert.ok(a.includes(x) && b.includes(y));`, errors: exact },
		{ code: `${strict}assert.ok(a.includes(x) || b.includes(y));`, errors: exact },
		{ code: `${strict}assert.ok(a.includes(b) && c);`, errors: exact },
		{ code: `${strict}assert.ok(ready && (count > 0 || list.includes("x")));`, errors: exact },
		{ code: `${strict}assert.ok(!a.includes(x) && b.includes(y));`, errors: exact },
		{ code: `${strict}assert.ok(s.indexOf(x) !== -1);`, errors: exact },
		{ code: `${strict}assert.ok(s.indexOf(x) != -1);`, errors: exact },
		{ code: `${strict}assert.ok(s.indexOf(x) >= 0);`, errors: exact },
		{ code: `${strict}assert.ok(s.indexOf(x) > -1);`, errors: exact },
		{ code: `${strict}assert.ok(-1 !== s.indexOf(x));`, errors: exact },
		{ code: `${strict}assert.ok(0 <= s.lastIndexOf(x));`, errors: exact },
		{ code: `${strict}assert.ok(x.includes(y) === true);`, errors: exact },
		{ code: `${strict}assert.ok(x.includes(y) == true);`, errors: exact },
		{ code: `${strict}assert.ok(true === x.includes(y));`, errors: exact },
		{ code: `${strict}assert.ok(x.includes(y) !== false);`, errors: exact },
		{ code: `${strict}assert.equal(x.includes(y), true);`, errors: exact },
		{ code: `${strict}assert.equal(true, x.includes(y));`, errors: exact },
		{ code: `${strict}assert.strictEqual(x.some(item => item.done), true);`, errors: exact },
		{ code: `${strict}assert.deepEqual(true, x.includes(y));`, errors: exact },
		{ code: `${strict}assert.deepStrictEqual(x.startsWith(y), true);`, errors: exact },
		{ code: 'import { equal } from "node:assert/strict";\nequal(x.includes(y), true);', errors: exact },
		{ code: `${loose}assert.strict(a.includes(b));`, errors: exact },
		{ code: `${loose}assert.strict.ok(a.includes(b));`, errors: exact },
		{ code: `assert.ok(a.includes(b));\n${strict}`, errors: exact },
		{ code: `${strict}function check(list: string[]) { assert.ok(list.includes("a")); }`, errors: exact },
		{ code: `${strict}assert.ok([...items].some(item => item.done));`, errors: exact },
		{ code: `${strict}assert.ok([currentTitle, nextTitle].includes("x"));`, errors: exact },
		{ code: `${strict}assert.ok(["admin", role].includes("admin"));`, errors: exact },
		{ code: `${strict}assert.ok([\`\${prefix}a\`, "b"].includes(name));`, errors: exact },
		{ code: `${strict}assert.ok([/a/, "b"].includes(name));`, errors: exact },
		{ code: `${strict}assert.ok([, "a"].includes(name));`, errors: exact },
		{ code: `${strict}assert.ok([current, "next"].indexOf(title) !== -1);`, errors: exact },
		{ code: `${strict}assert.equal([current, "next"].includes(title), true);`, errors: exact },
		{ code: 'const assert = require("node:assert").strict;\nassert.ok(a.includes(b));', errors: exact },
		{ code: 'const { strict: assert } = require("assert");\nassert(a.includes(b));', errors: exact },
		{ code: 'const assert = require(`node:assert`);\nassert.ok(a.includes(b));', errors: exact },
	],
});

tester.run("studenify/no-json-cast", noJsonCastRule, {
	valid: [
		"const body: unknown = await res.json();",
		"const body = (await res.json()) as unknown;",
		"const data = JSON.parse(text) as unknown;",
		"const data = <unknown>JSON.parse(text);",
		"const body = (await req.json().catch(() => null)) as unknown;",
		"const theme = readTheme(await res.json());",
		"const value = (await load()) as Theme;",
		"const response = NextResponse.json(payload) as Response;",
		"const parsed = parser.parse(text) as Tree;",
		"const data = (await fetch(url).then(r => r.json())) as unknown;",
		"const data = (await fetch(url).then(r => r.text())) as string;",
		"const data = (await r.text().then(JSON.parse)) as unknown;",
		"const results = (await load()).results as Result[];",
		"const tree = custom.JSON.parse(text) as Tree;",
		"const body: unknown = JSON.parse(text);",
		"const text: string = await res.text();",
		"const theme: Theme = readTheme(await res.json());",
		"const count: number = 3;",
	],
	invalid: [
		{ code: "const body = (await res.json()) as { title: string };", errors: cast },
		{ code: "const body = await res.json() as Body;", errors: cast },
		{ code: "const data = JSON.parse(text) as Data;", errors: cast },
		{ code: "const data = <Data>JSON.parse(text);", errors: cast },
		{ code: "const body = (await req.json().catch(() => ({}))) as { title?: unknown };", errors: cast },
		{ code: "const body = (await req.json().catch(() => null)) as Body | null;", errors: cast },
		{ code: "const snapshot = fetch(url).then(r => r.json() as Promise<Snapshot>);", errors: cast },
		{ code: "const body = (await (await post(x)).json()) as { theme: Theme };", errors: cast },
		{ code: "const data = JSON.parse(text) as unknown as Data;", errors: cast },
		{ code: "const data = JSON.parse(text) as any;", errors: cast },
		{ code: "const body = (await fetch(u).then((r) => r.json())) as KeysResponse;", errors: cast },
		{ code: "const body = (await fetch(u).then(async r => await r.json())) as Body;", errors: cast },
		{ code: "const body = (await fetch(u).then(function (r) { return r.json(); })) as Body;", errors: cast },
		{ code: "const data = r.text().then(JSON.parse) as Promise<Data>;", errors: cast },
		{ code: "const data = (await r.text().then(JSON.parse)) as Data;", errors: cast },
		{ code: "const results = (await res.json()).results as Result[];", errors: cast },
		{ code: 'const rows = (await res.json())["rows"] as Row[];', errors: cast },
		{ code: "const first = JSON.parse(text)[0] as Row;", errors: cast },
		{ code: "const issued = JSON.parse(raw).sessions as Session[];", errors: cast },
		{ code: "const data = globalThis.JSON.parse(text) as Data;", errors: cast },
		{ code: "const body: PromptView = await res.json();", errors: cast },
		{ code: "const pids: number[] = JSON.parse(text);", errors: cast },
		{ code: "const [first, second]: number[] = JSON.parse(text);", errors: cast },
		{ code: "const body: Body = await fetch(u).then(r => r.json());", errors: cast },
		{ code: "const keys: Key[] = (await res.json()).keys;", errors: cast },
	],
});

tester.run("studenify/no-react-dom-client", noReactDomClientRule, {
	valid: [
		'import { createPortal } from "react-dom";',
		'import { renderToString } from "react-dom/server";',
		'const load = () => import("react-dom");',
		"const load = (name: string) => import(name);",
		"const load = (name: string) => import(`react-dom/${name}`);",
		'const client = require("react-dom");',
		'export { createPortal } from "react-dom";',
		"export const name = 'react-dom/client';",
		'const client = custom.require("react-dom/client");',
	],
	invalid: [
		{ code: 'import { createRoot } from "react-dom/client";', errors: browser },
		{ code: 'import type { Root } from "react-dom/client";', errors: browser },
		{ code: 'import "react-dom/client";', errors: browser },
		{ code: 'export { createRoot } from "react-dom/client";', errors: browser },
		{ code: 'export * from "react-dom/client";', errors: browser },
		{ code: 'export * as client from "react-dom/client";', errors: browser },
		{ code: 'const load = () => import("react-dom/client");', errors: browser },
		{ code: "const load = () => import(`react-dom/client`);", errors: browser },
		{ code: 'const client = require("react-dom/client");', errors: browser },
		{ code: "const client = require(`react-dom/client`);", errors: browser },
	],
});

describe("the repo's ESLint config", () => {
	const eslint = new ESLint({ cwd: REPO });
	const lint = async (filePath: string, code: string) => {
		const [result] = await eslint.lintText(code, { filePath: path.join(REPO, filePath) });
		return result!.messages.map(message => ({ ruleId: message.ruleId, message: message.message }));
	};
	const pathLaw = (imported: string) => [{ ruleId: "import/no-restricted-paths", message: `Unexpected path "${imported}" imported in restricted zone. ${BROWSER_IMPORT}` }];
	const reactDomClient = [{ ruleId: "studenify/no-react-dom-client", message: BROWSER_IMPORT }];

	it("bars lib/ from the server, agent and store layers", async () => {
		assert.deepEqual(await lint("lib/x.ts", 'import { readSettingsRecord } from "@/src/server";\nexport const read = readSettingsRecord;\n'), pathLaw("@/src/server"));
		assert.deepEqual(await lint("lib/x.ts", 'import * as chats from "../src/store/chats.ts";\nexport { chats };\n'), pathLaw("../src/store/chats.ts"));
		assert.deepEqual(await lint("lib/x.ts", 'export const load = () => import("@/src/agent/chatgpt-search.ts");\n'), pathLaw("@/src/agent/chatgpt-search.ts"));
	});

	it("bars src/client-protocol from the server, agent and store layers", async () => {
		assert.deepEqual(await lint("src/client-protocol/x.ts", 'export type * from "../server/auth.ts";\n'), pathLaw("../server/auth.ts"));
		assert.deepEqual(await lint("src/client-protocol/x.ts", 'import * as search from "../agent/chatgpt-search.ts";\nexport { search };\n'), pathLaw("../agent/chatgpt-search.ts"));
		assert.deepEqual(await lint("src/client-protocol/x.ts", 'import * as auth from "../store/auth.ts";\nexport { auth };\n'), pathLaw("../store/auth.ts"));
	});

	it("lets lib/ and src/client-protocol import the core and the protocol", async () => {
		assert.deepEqual(await lint("lib/x.ts", 'import { resolveSettings } from "@/src/core";\nimport { PROTOCOL_ROUTES } from "../src/client-protocol/index.ts";\nexport { resolveSettings, PROTOCOL_ROUTES };\n'), []);
		assert.deepEqual(await lint("src/client-protocol/x.ts", 'export type { ChatInput } from "../core/input-events.ts";\n'), []);
	});

	it("holds components/, app/, src/core and src/agent to their layers", async () => {
		const rules = async (filePath: string, code: string) => (await lint(filePath, code)).map(message => message.ruleId);
		const restricted = ["import/no-restricted-paths"];
		assert.deepEqual(await rules("components/x.tsx", 'import { readSettingsRecord } from "@/src/server";\nexport const read = readSettingsRecord;\n'), restricted);
		assert.deepEqual(await rules("components/x.tsx", 'import * as chats from "@/src/store/chats.ts";\nexport { chats };\n'), restricted);
		assert.deepEqual(await rules("components/x.tsx", 'import { resolveSettings } from "@/src/core";\nexport { resolveSettings };\n'), []);
		assert.deepEqual(await rules("app/x/page.tsx", 'import * as chats from "@/src/store/chats.ts";\nexport { chats };\n'), restricted);
		assert.deepEqual(await rules("app/x/page.tsx", 'import * as search from "@/src/agent/chatgpt-search.ts";\nexport { search };\n'), restricted);
		assert.deepEqual(await rules("app/x/page.tsx", 'import { readSettingsRecord } from "@/src/server";\nexport const read = readSettingsRecord;\n'), []);
		assert.deepEqual(await rules("src/core/x.ts", 'import * as chats from "../store/chats.ts";\nexport { chats };\n'), restricted);
		assert.deepEqual(await rules("src/core/x.ts", 'import * as auth from "../server/auth.ts";\nexport { auth };\n'), restricted);
		assert.deepEqual(await rules("src/core/x.ts", 'import * as search from "../agent/chatgpt-search.ts";\nexport { search };\n'), restricted);
		assert.deepEqual(await rules("src/agent/x.ts", 'import * as auth from "../server/auth.ts";\nexport { auth };\n'), restricted);
		assert.deepEqual(await rules("src/agent/x.ts", 'import * as chats from "../store/chats.ts";\nexport { chats };\n'), restricted);
	});

	it("bans react-dom/client in browser and SDK source in every import form", async () => {
		const createRoot = 'import { createRoot } from "react-dom/client";\nexport { createRoot };\n';
		for (const file of ["components/x.tsx", "lib/x.ts", "app/x/page.tsx", "src/core/x.ts", "src/client-protocol/x.ts"]) {
			assert.deepEqual(await lint(file, createRoot), reactDomClient, file);
		}
		assert.deepEqual(await lint("components/x.tsx", "export const load = () => import(`react-dom/client`);\n"), reactDomClient);
		assert.deepEqual(await lint("components/x.tsx", 'export const load = () => import("react-dom/client");\n'), reactDomClient);
		assert.deepEqual(await lint("lib/x.ts", 'export const client = require("react-dom/client");\n'), reactDomClient);
		assert.deepEqual(await lint("lib/x.ts", "export const client = require(`react-dom/client`);\n"), reactDomClient);
		assert.deepEqual(await lint("app/x/page.tsx", 'export { createRoot } from "react-dom/client";\n'), reactDomClient);
		assert.deepEqual(await lint("src/core/x.ts", 'export * from "react-dom/client";\n'), reactDomClient);
	});

	it("leaves react-dom/client to the server, agent and store layers and to tests", async () => {
		const createRoot = 'import { createRoot } from "react-dom/client";\nexport { createRoot };\n';
		for (const file of ["src/server/x.ts", "src/agent/x.ts", "src/store/x.ts", "tests/x.test.tsx"]) {
			assert.deepEqual(await lint(file, createRoot), [], file);
		}
		assert.deepEqual(await lint("components/x.tsx", 'import { createPortal } from "react-dom";\nexport { createPortal };\n'), []);
	});

	it("lints .cjs tests with exact-assertions alone", async () => {
		const code = 'const assert = require("node:assert/strict");\nconst { test } = require("node:test");\ntest("x", () => {\n\tassert.ok(html.includes("katex"));\n});\n';
		const expected = [{ ruleId: "studenify/exact-assertions", message: EXACT_ASSERTIONS }];
		for (const file of ["tests/x.test.cjs", "plugins/flashcards/tests/x.test.cjs", "plugins/flashcards/tests/fixture.cjs", "lib/x.test.cjs", ".github/scripts/x.test.cjs"]) {
			assert.deepEqual(await lint(file, code), expected, file);
			const config: { rules: Record<string, unknown>; languageOptions: { sourceType: string } } = await eslint.calculateConfigForFile(path.join(REPO, file));
			assert.deepEqual(Object.keys(config.rules), ["studenify/exact-assertions"], file);
			assert.equal(config.languageOptions.sourceType, "commonjs", file);
		}
		assert.deepEqual(await lint("lib/x.cjs", code), []);
	});

	it("wires the exact-assertions and no-json-cast rules", async () => {
		const substring = 'import assert from "node:assert/strict";\nassert.ok(html.includes("katex"));\n';
		for (const file of ["tests/x.test.ts", "tests/e2e/x.e2e.ts", "tests/x.tsx", "plugins/flashcards/tests/native.mjs", "lib/x.test.ts", "components/x.test.tsx", "examples/plugins/x.test.js", "selfhost/tests/x.ts"]) {
			assert.deepEqual(await lint(file, substring), [{ ruleId: "studenify/exact-assertions", message: EXACT_ASSERTIONS }], file);
		}
		assert.deepEqual(await lint("app/api/x/route.ts", "export async function POST(req: Request) {\n\treturn (await req.json()) as { title: string };\n}\n"), [{ ruleId: "studenify/no-json-cast", message: NO_JSON_CAST }]);
	});

	it("leaves runtime assertions outside tests to the code", async () => {
		const runtime = 'import assert from "node:assert/strict";\nconst VALID = ["a", "b"];\nexport function check(k: string) {\n\tassert.ok(VALID.includes(k));\n}\n';
		for (const file of ["src/server/x.ts", "lib/x.ts", "components/x.tsx", "app/x/page.tsx", "plugins/flashcards/x.mjs"]) {
			assert.deepEqual(await lint(file, runtime), [], file);
		}
	});
});

describe("eslint-suppressions.json", () => {
	it("holds only exact-assertions and no-json-cast violations", () => {
		const suppressions: unknown = JSON.parse(fs.readFileSync(path.join(REPO, "eslint-suppressions.json"), "utf8"));
		assert.ok(suppressions && typeof suppressions === "object");
		const allowed = new Set(["studenify/exact-assertions", "studenify/no-json-cast"]);
		const rules = new Set(Object.values(suppressions).flatMap(byRule => Object.keys(byRule)));
		assert.deepEqual([...rules].filter(rule => !allowed.has(rule)), []);
	});
});
