/**
 * The keys composition (auth-keys wave, 2026-09-19): env-reflecting store +
 * env-wins precedence + the masked status view. Owner decisions pinned:
 *  - real env always wins; a PUT to an env-owned var persists to the file
 *    but never overwrites the env copy (status reports shadowedByEnv);
 *  - saves/deletes take effect immediately (file + process.env together);
 *  - unknown file vars are preserved and surfaced, never editable.
 *
 * LH_AUTH_FILE redirects to a fresh tmp dir BEFORE the imports (the seam is
 * module-load bound); the \"real env\" var is set before src/server/keys.ts
 * first loads so the boot snapshot treats it as real environment. All
 * values here are throwaway test strings — never real secrets.
 */

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, describe, it } from "node:test";
import { externalCliEnv } from "../src/core/auth-env.ts";

// THIS PROCESS'S ENV IS THE TEST SUBJECT — strip any inherited catalog vars
// (a developer shell may export REAL keys; tests use throwaway values only,
// never real secrets). The strip affects only this disposable child process.
for (const varName of [
	"OPENROUTER_API_KEY",
	"DEEPGRAM_API_KEY",
	"TAVILY_API_KEY",
	"BRAVE_API_KEY",
	"EXA_API_KEY",
	"FIRECRAWL_API_KEY",
	"OLLAMA_API_KEY",
	"GOOGLE_SEARCH_API_KEY",
	"GOOGLE_CSE_ID",
	"OPENAI_API_KEY",
	"FUTURE_PLANS_TOKEN",
]) {
	delete process.env[varName];
}

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "lh-server-keys-"));
const AUTH = path.join(TMP, "auth.json");
process.env.LH_AUTH_FILE = AUTH;

// The file BEFORE first boot: a shadowed OpenRouter (env will differ) + an
// unknown var that must survive every write and surface as a generic row.
fs.writeFileSync(
	AUTH,
	JSON.stringify({
		OPENROUTER_API_KEY: "sk-or-v1-filefilefile",
		FUTURE_PLANS_TOKEN: "opaque-plans-token",
	}),
);
// Real env (set BEFORE the module's first import → boot snapshots it):
process.env.OPENROUTER_API_KEY = "sk-or-v1-envvalue99";

// Import AFTER env setup — module init runs the boot fill-gap + snapshot.
const { deleteKey, initAuthEnv, keyStatuses, keyValue, resolveKeyStatuses, saveKey, isWritableAuthKey } = await import(
	"../src/server/keys.ts"
);
const { authStore } = await import("../src/store/auth.ts");

const ENV_OWNED = "sk-or-v1-envvalue99";

after(() => {
	delete process.env.OPENROUTER_API_KEY;
	delete process.env.DEEPGRAM_API_KEY;
	delete process.env.OPENAI_API_KEY;
	fs.rmSync(TMP, { recursive: true, force: true });
});

describe("boot fill-gap + precedence", () => {
	it("env-owned var: env wins, shadow reported, file copy kept", () => {
		const row = keyStatuses().find((s) => s.id === "OPENROUTER_API_KEY")!;
		assert.equal(row.source, "env");
		assert.ok(row.shadowedByEnv, "file value differs from the env value");
		assert.equal(row.masked, `…${ENV_OWNED.slice(-4)} (${ENV_OWNED.length} chars)`);
		assert.equal(authStore.authVars().OPENROUTER_API_KEY, "sk-or-v1-filefilefile", "file copy untouched");
		assert.equal(externalCliEnv().OPENROUTER_API_KEY, ENV_OWNED, "external CLIs retain launch-env ownership");
	});

	it("external CLIs never receive the desktop API capability", () => {
		const env = externalCliEnv({ ...process.env, PATH: "/usr/bin", LH_DESKTOP_SERVER: "1", LH_DESKTOP_API_SECRET: "d".repeat(64) });
		assert.equal(env.LH_DESKTOP_API_SECRET, undefined);
		assert.equal(env.LH_DESKTOP_SERVER, undefined);
		assert.equal(env.PATH, "/usr/bin", "ordinary launch env is kept");
	});

	it("unknown file var: fill-gapped into env, surfaced as a generic row", () => {
		assert.equal(process.env.FUTURE_PLANS_TOKEN, "opaque-plans-token", "reflected at boot");
		assert.equal(externalCliEnv().FUTURE_PLANS_TOKEN, undefined, "external CLIs exclude unknown file-only injections too");
		const row = keyStatuses().find((s) => s.id === "FUTURE_PLANS_TOKEN")!;
		assert.equal(row.info, null, "no curated form");
		assert.equal(row.source, "file");
		assert.ok(row.present);
	});

	it("absent curated keys: not present, source none", () => {
		const row = keyStatuses().find((s) => s.id === "DEEPGRAM_API_KEY")!;
		assert.ok(!row.present);
		assert.equal(row.source, "none");
		assert.equal(row.masked, null);
		assert.ok(row.info, "catalog metadata still present for the page form");
	});

	it("keyValue resolves env-first", () => {
		assert.equal(keyValue("OPENROUTER_API_KEY"), ENV_OWNED);
		assert.equal(keyValue("FUTURE_PLANS_TOKEN"), "opaque-plans-token");
		assert.equal(keyValue("DEEPGRAM_API_KEY"), undefined);
	});
});

describe("saveKey / deleteKey (immediate effect, no restart)", () => {
	it("save reflects into env + file (fill-gap set)", () => {
		const value = "d".repeat(40); // throwaway, ≥ Deepgram floor
		const r = saveKey("DEEPGRAM_API_KEY", value);
		assert.ok(r.ok);
		assert.equal(process.env.DEEPGRAM_API_KEY, value, "env updated immediately");
		assert.equal(externalCliEnv().DEEPGRAM_API_KEY, undefined);
		assert.equal(authStore.authVars().DEEPGRAM_API_KEY, value, "file updated");
		assert.equal(r.status.source, "file", "the reflected copy is the store's — the file is its origin of truth");
		assert.ok(!r.status.shadowedByEnv);
	});

	it("save to an env-owned var: file updated, env NOT overwritten, shadow reported", () => {
		const r = saveKey("OPENROUTER_API_KEY", "sk-or-v1-newvalue12345");
		assert.ok(r.ok);
		assert.equal(process.env.OPENROUTER_API_KEY, ENV_OWNED, "real env untouched");
		assert.equal(externalCliEnv().OPENROUTER_API_KEY, ENV_OWNED, "saving a shadowed key cannot remove real env ownership");
		assert.equal(authStore.authVars().OPENROUTER_API_KEY, "sk-or-v1-newvalue12345", "file updated for later");
		assert.ok(r.status.shadowedByEnv);
	});

	it("bad shape: rejected, nothing stored or reflected", () => {
		const before = JSON.stringify(authStore.authVars());
		const r = saveKey("DEEPGRAM_API_KEY", "short");
		assert.ok(!r.ok);
		if (!r.ok) assert.match(r.error, /at least 20/);
		assert.equal(JSON.stringify(authStore.authVars()), before);
		assert.equal(process.env.DEEPGRAM_API_KEY, "d".repeat(40));
	});

	it("unknown id: rejected with the supported list", () => {
		const r = saveKey("FUTURE_PLANS_TOKEN", "anything-at-all-here");
		assert.ok(!r.ok);
		if (!r.ok) assert.match(r.error, /FUTURE_PLANS_TOKEN/);
	});

	it("delete removes env + file for fill-gap vars", () => {
		const row = deleteKey("DEEPGRAM_API_KEY");
		assert.ok(!row.present);
		assert.equal(process.env.DEEPGRAM_API_KEY, undefined, "env copy was ours — removed");
		assert.ok(!("DEEPGRAM_API_KEY" in authStore.authVars()));
	});

	it("delete of an env-owned var: file copy gone, env remains (env wins)", () => {
		const row = deleteKey("OPENROUTER_API_KEY");
		assert.equal(row.source, "env");
		assert.ok(row.present, "still live from the real env");
		assert.ok(!row.shadowedByEnv, "nothing left in the file to shadow");
		assert.equal(process.env.OPENROUTER_API_KEY, ENV_OWNED);
	});

	it("re-running initAuthEnv is idempotent — deleted vars never resurrect", () => {
		initAuthEnv();
		assert.equal(process.env.DEEPGRAM_API_KEY, undefined, "file entry gone → no re-fill");
	});

	describe("model-provider keys (provider-keys interlude)", () => {
		it("absent provider keys do NOT spam status rows — the dropdown is discovery", () => {
			const rows = keyStatuses().map((s) => s.id);
			assert.ok(!rows.includes("OPENAI_API_KEY"), "never saved → no row");
			assert.ok(!rows.includes("ZAI_API_KEY"));
		});

		it("save via provider env var: generic guard, reflected immediately", () => {
			const value = "sk-throwaway-openai-0123456789"; // never a real secret
			const r = saveKey("OPENAI_API_KEY", value);
			assert.ok(r.ok);
			assert.equal(process.env.OPENAI_API_KEY, value, "env updated immediately");
			assert.equal(authStore.authVars().OPENAI_API_KEY, value, "file updated");
			const row = keyStatuses().find((s) => s.id === "OPENAI_API_KEY")!;
			assert.ok(row.present);
			assert.equal(row.source, "file", "fill-gap reflection — origin is the store");
		});

		it("provider truncations/whitespace are 400s (paste hygiene only)", () => {
			assert.ok(!saveKey("OPENAI_API_KEY", "short").ok);
			assert.ok(!saveKey("OPENAI_API_KEY", "has whitespace now").ok);
			// no family check anymore — any ≥12-char token passes
			assert.ok(saveKey("OPENROUTER_API_KEY", "not-sk-or-but-12chars").ok);
		});

		it("isWritableAuthKey: curated ∪ provider env vars; unknown stays unwritable", () => {
			assert.ok(isWritableAuthKey("DEEPGRAM_API_KEY"));
			assert.ok(isWritableAuthKey("OPENROUTER_API_KEY"));
			assert.ok(isWritableAuthKey("OPENAI_API_KEY"));
			assert.ok(!isWritableAuthKey("FUTURE_PLANS_TOKEN"));
			assert.ok(!isWritableAuthKey("ANTHROPIC_AUTH_TOKEN"), "anthropic alternates stay env-only");
		});

		it("delete of a provider key: env + file both cleared", () => {
			deleteKey("OPENAI_API_KEY");
			assert.equal(process.env.OPENAI_API_KEY, undefined);
			assert.ok(!("OPENAI_API_KEY" in authStore.authVars()));
			// cleanup the openrouter save from the guard test too
			deleteKey("OPENROUTER_API_KEY");
			assert.ok(!("OPENROUTER_API_KEY" in authStore.authVars()));
		});
	});
});

describe("resolveKeyStatuses (pure projection)", () => {
	it("same value in env and file is NOT shadowed (redundant, not misleading)", () => {
		const row = resolveKeyStatuses(
			{ BRAVE_API_KEY: "BSA-same-value-throwaway-01234" },
			{ BRAVE_API_KEY: "BSA-same-value-throwaway-01234" },
			new Set(["BRAVE_API_KEY"]),
		).find((s) => s.id === "BRAVE_API_KEY")!;
		assert.ok(row, "the curated id is always in the projection");
		assert.equal(row.source, "env");
		assert.ok(!row.shadowedByEnv, "same value both places: redundant, not shadowed");
	});
});

describe("plaintext never leaves the store", () => {
	it("no row of GET /api/keys contains a stored plaintext value", async () => {
		const fileValue = "sk-throwaway-openai-plaintext-0123456789";
		const deepgram = "q".repeat(40);
		assert.ok(saveKey("OPENAI_API_KEY", fileValue).ok);
		assert.ok(saveKey("DEEPGRAM_API_KEY", deepgram).ok);
		try {
			const { GET } = await import("../app/api/keys/route.ts");
			const body = await (await GET()).json() as { keys: { id: string; masked: string | null }[] };
			const secrets = [fileValue, deepgram, ENV_OWNED, "opaque-plans-token"];
			for (const row of body.keys) {
				const text = JSON.stringify(row);
				for (const secret of secrets) assert.ok(!text.includes(secret), `${row.id} leaks a plaintext value`);
			}
			assert.ok(body.keys.some((row) => row.id === "OPENAI_API_KEY" && row.masked));
			assert.ok(body.keys.some((row) => row.id === "OPENROUTER_API_KEY" && row.masked));
			assert.ok(body.keys.some((row) => row.id === "FUTURE_PLANS_TOKEN" && row.masked));
		} finally {
			deleteKey("OPENAI_API_KEY");
			deleteKey("DEEPGRAM_API_KEY");
		}
	});

	it("GET /api/stt/token never returns the DEEPGRAM_API_KEY value", async () => {
		const deepgram = "k".repeat(40);
		assert.ok(saveKey("DEEPGRAM_API_KEY", deepgram).ok);
		const realFetch = globalThis.fetch;
		const sent: string[] = [];
		let reply: () => Response = () => Response.json({ access_token: "short-lived-grant" });
		globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
			sent.push(String((init?.headers as Record<string, string>).Authorization));
			return reply();
		}) as typeof fetch;
		try {
			const { GET } = await import("../app/api/stt/token/route.ts");
			const ok = await GET();
			const okText = await ok.text();
			assert.equal(ok.status, 200);
			assert.deepEqual(JSON.parse(okText), { token: "short-lived-grant" });
			assert.ok(!okText.includes(deepgram));
			assert.deepEqual(sent, [`Token ${deepgram}`]);
			reply = () => new Response("forbidden", { status: 403 });
			const denied = await GET();
			assert.equal(denied.status, 502);
			assert.ok(!(await denied.text()).includes(deepgram));
			const logged: unknown[][] = [];
			const realError = console.error;
			console.error = (...args: unknown[]) => { logged.push(args); };
			try {
				reply = () => new Response(`{"err":"bad key ${deepgram}","detail":"upstream internals"}`, { status: 403 });
				const echoed = await GET();
				const echoedText = await echoed.text();
				assert.equal(echoed.status, 502);
				assert.ok(!echoedText.includes(deepgram), "an echoed key never reaches the client");
				assert.ok(!echoedText.includes("upstream internals"), "upstream detail stays out of the client message");
				assert.match(JSON.parse(echoedText).message, /Member/, "a 403 keeps the role hint");
				reply = () => new Response(`teapot ${deepgram}`, { status: 500 });
				const failed = await GET();
				const failedText = await failed.text();
				assert.ok(!failedText.includes(deepgram) && !failedText.includes("teapot"));
				assert.doesNotMatch(JSON.parse(failedText).message, /Member/);
				const serverLog = logged.map((args) => args.map(String).join(" ")).join("\n");
				assert.match(serverLog, /upstream internals/, "the detail goes to the server log");
				assert.ok(!serverLog.includes(deepgram), "the server log never carries the key");
				const stored = process.env.DEEPGRAM_API_KEY;
				process.env.DEEPGRAM_API_KEY = `${deepgram}\n`;
				try {
					logged.length = 0;
					reply = () => new Response(`bad key ${deepgram}`, { status: 401 });
					assert.ok(!(await (await GET()).text()).includes(deepgram));
					assert.ok(!logged.map((args) => args.map(String).join(" ")).join("\n").includes(deepgram), "a key stored with whitespace is still redacted");
				} finally {
					if (stored === undefined) delete process.env.DEEPGRAM_API_KEY; else process.env.DEEPGRAM_API_KEY = stored;
				}
			} finally {
				console.error = realError;
			}
			reply = () => { throw new Error(`unreachable with ${deepgram}`); };
			const down = await GET();
			assert.equal(down.status, 502);
			assert.ok(!(await down.text()).includes(deepgram));
		} finally {
			globalThis.fetch = realFetch;
			deleteKey("DEEPGRAM_API_KEY");
		}
	});
});
