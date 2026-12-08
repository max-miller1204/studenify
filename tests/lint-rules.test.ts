import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, it } from "node:test";
import tsParser from "@typescript-eslint/parser";
import { ESLint, RuleTester } from "eslint";
import studenify from "../eslint-rules/index.mjs";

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
const strict = 'import assert from "node:assert/strict";\n';
const exact = [{ message: EXACT_ASSERTIONS }];
const cast = [{ message: NO_JSON_CAST }];

tester.run("studenify/exact-assertions", exactAssertionsRule, {
	valid: [
		`${strict}assert.equal(html, "<p>x</p>");`,
		`${strict}assert.match(html, /power rule/);`,
		`${strict}assert.ok(!html.includes("secret"));`,
		`${strict}assert.ok(list.length > 0);`,
		`${strict}assert.ok(ready);`,
		`${strict}assert.equal(list.includes("a"), true);`,
		`${strict}assert.ok(list.every(item => item.done));`,
		`${strict}assert.ok(a.includes(b) && c);`,
		'function assert(condition: boolean) { if (!condition) throw new Error("no"); }\nassert(list.includes("a"));',
		'import assert from "./my-assert.ts";\nassert.ok(list.includes("a"));',
	],
	invalid: [
		{ code: `${strict}assert.ok(html.includes("katex"));`, errors: exact },
		{ code: `${strict}assert.ok(html.includes("katex"), "math renders");`, errors: exact },
		{ code: `${strict}assert(document.body.textContent?.includes("Waiting"));`, errors: exact },
		{ code: `${strict}assert.ok((html.includes("a")));`, errors: exact },
		{ code: `${strict}assert.ok(models.some(model => model.id === "x"));`, errors: exact },
		{ code: `${strict}assert.ok(shards.has(provider));`, errors: exact },
		{ code: `${strict}assert.ok(file.startsWith(home));`, errors: exact },
		{ code: `${strict}assert.ok(name.endsWith(".md"));`, errors: exact },
		{ code: `${strict}assert.ok(row!.className.split(" ").includes("grid"));`, errors: exact },
		{ code: 'import assert from "node:assert";\nassert.ok(a.includes(b));', errors: exact },
		{ code: 'import { strict as check } from "node:assert";\ncheck.ok(a.includes(b));\ncheck(a.includes(b));', errors: [...exact, ...exact] },
		{ code: 'import { ok } from "node:assert/strict";\nok(a.includes(b));', errors: exact },
		{ code: 'import * as assert from "node:assert";\nassert.strict.ok(a.includes(b));', errors: exact },
		{ code: 'const assert = require("node:assert/strict");\nassert.ok(a.includes(b));', errors: exact },
		{ code: 'const { ok } = require("assert");\nok(a.includes(b));', errors: exact },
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
	],
});

describe("the repo's ESLint config", () => {
	const eslint = new ESLint({ cwd: REPO });
	const lint = async (filePath: string, code: string) => {
		const [result] = await eslint.lintText(code, { filePath: path.join(REPO, filePath) });
		return result!.messages.map(message => ({ ruleId: message.ruleId, message: message.message }));
	};
	const pathLaw = (imported: string) => [{ ruleId: "import/no-restricted-paths", message: `Unexpected path "${imported}" imported in restricted zone. ${BROWSER_IMPORT}` }];
	const reactDomClient = [{ ruleId: "no-restricted-imports", message: `'react-dom/client' import is restricted from being used. ${BROWSER_IMPORT}` }];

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

	it("bans react-dom/client in host source and leaves tests and react-dom alone", async () => {
		const createRoot = 'import { createRoot } from "react-dom/client";\nexport { createRoot };\n';
		assert.deepEqual(await lint("components/x.tsx", createRoot), reactDomClient);
		assert.deepEqual(await lint("lib/x.ts", createRoot), reactDomClient);
		assert.deepEqual(await lint("app/x/page.tsx", createRoot), reactDomClient);
		assert.deepEqual(await lint("src/server/x.ts", createRoot), reactDomClient);
		assert.deepEqual(await lint("src/core/x.ts", createRoot), reactDomClient);
		assert.deepEqual(await lint("components/x.tsx", 'export const load = () => import("react-dom/client");\n'), [{ ruleId: "no-restricted-syntax", message: BROWSER_IMPORT }]);
		assert.deepEqual(await lint("components/x.tsx", 'import { createPortal } from "react-dom";\nexport { createPortal };\n'), []);
		assert.deepEqual(await lint("tests/x.test.tsx", createRoot), []);
	});

	it("wires the exact-assertions and no-json-cast rules", async () => {
		assert.deepEqual(await lint("tests/x.test.ts", 'import assert from "node:assert/strict";\nassert.ok(html.includes("katex"));\n'), [{ ruleId: "studenify/exact-assertions", message: EXACT_ASSERTIONS }]);
		assert.deepEqual(await lint("app/api/x/route.ts", "export async function POST(req: Request) {\n\treturn (await req.json()) as { title: string };\n}\n"), [{ ruleId: "studenify/no-json-cast", message: NO_JSON_CAST }]);
	});
});

describe("eslint-suppressions.json", () => {
	it("holds only the three rules' old violations", () => {
		const suppressions: unknown = JSON.parse(fs.readFileSync(path.join(REPO, "eslint-suppressions.json"), "utf8"));
		assert.ok(suppressions && typeof suppressions === "object");
		const rules = new Set(Object.values(suppressions).flatMap(byRule => Object.keys(byRule)));
		const allowed = new Set(["import/no-restricted-paths", "no-restricted-imports", "no-restricted-syntax", "studenify/exact-assertions", "studenify/no-json-cast"]);
		assert.deepEqual([...rules].filter(rule => !allowed.has(rule)), []);
	});
});
