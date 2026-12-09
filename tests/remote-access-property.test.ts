import "./helpers/fresh-auth-data-dir.ts";
import "./helpers/auth-data-dir.ts";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, it } from "node:test";
import fc from "fast-check";
import { NextRequest } from "next/server";
import { proxy } from "../proxy.ts";
import {
	authDir,
	CLI_SESSION_TTL_MS,
	createPairingLink,
	issueSession,
	LAST_SEEN_INTERVAL_MS,
	PAIRING_CODE_ALPHABET,
	PAIRING_CODE_LENGTH,
	PAIRING_TTL_MS,
	revokeSession,
} from "../selfhost/src/auth-store.ts";
import { browserSession, sessionState } from "../src/server/auth-routes.ts";
import { AUTH_TEST_DATA_DIR, cookieName } from "./helpers/auth-data-dir.ts";

const origin = "http://localhost:3000";
const host = "localhost:3000";
const SAME_ORIGIN = { host, "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty", origin } as const;
const START = Date.parse("2026-12-01T09:00:00.000Z");
const DAY_MS = 24 * 60 * 60_000;

interface Code { code: string; expiresAt: number; used: boolean }
interface Client { name: string; token: string; sessionId: string; expiresAt: number; revoked: boolean }
interface Model { now: number; codes: Code[]; clients: Client[] }
interface Real { setTime: (now: number) => void }

const live = (model: Model, client: Client) => !client.revoked && model.now < client.expiresAt;

function describeClient(model: Model, client: Client): string {
	const expiry = Number.isFinite(client.expiresAt) ? `expires at +${client.expiresAt - START} ms` : "never expires";
	return `${client.name} (${client.revoked ? "unpaired" : "paired"}, ${expiry}, clock at +${model.now - START} ms)`;
}

function gate(token: string, bearer: boolean): "passed" | number {
	const headers: Record<string, string> = bearer ? { authorization: `Bearer ${token}` } : { ...SAME_ORIGIN, cookie: `${cookieName()}=${token}` };
	const response = proxy(new NextRequest(`${origin}/api/chats`, { headers }));
	return response.headers.get("x-middleware-next") === "1" ? "passed" : response.status;
}

async function sessionIdOf(cookie: string): Promise<string> {
	const state: unknown = await sessionState(new Request(`${origin}/api/auth/session`, { headers: { ...SAME_ORIGIN, cookie } })).json();
	if (state && typeof state === "object" && "sessionId" in state && typeof state.sessionId === "string") return state.sessionId;
	throw new Error(`a freshly paired browser reads as signed out: ${JSON.stringify(state)}`);
}

class CreateCode implements fc.AsyncCommand<Model, Real> {
	check = () => true;
	async run(model: Model): Promise<void> {
		const link = createPairingLink(AUTH_TEST_DATA_DIR);
		model.codes.push({ code: link.code, expiresAt: model.now + PAIRING_TTL_MS, used: false });
		assert.equal(Date.parse(link.expiresAt), model.now + PAIRING_TTL_MS);
	}
	toString = () => "createCode";
}

async function claim(model: Model, code: string, label: string): Promise<void> {
	const known = model.codes.find((candidate) => candidate.code === code);
	const response = await browserSession(new Request(`${origin}/api/auth/browser-session`, {
		method: "POST",
		headers: { ...SAME_ORIGIN, "content-type": "application/json" },
		body: JSON.stringify({ credential: code }),
	}));
	const accepted = known !== undefined && !known.used && model.now < known.expiresAt;
	const pending = model.codes.filter((candidate) => !candidate.used && model.now < candidate.expiresAt).length;
	assert.equal(response.status, accepted ? 200 : 401, `${label}: ${known ? `code ${model.codes.indexOf(known)} (used ${known.used}, expires at +${known.expiresAt - START} ms, clock at +${model.now - START} ms)` : "a code never issued"}, ${pending} valid code(s) pending`);
	if (!known || !accepted) return;
	known.used = true;
	const cookie = response.headers.get("set-cookie")?.split(";")[0] ?? "";
	const token = cookie.slice(`${cookieName()}=`.length);
	model.clients.push({ name: `browser ${model.clients.length}`, token, sessionId: await sessionIdOf(cookie), expiresAt: Number.POSITIVE_INFINITY, revoked: false });
}

class ClaimIssued implements fc.AsyncCommand<Model, Real> {
	constructor(readonly pick: number) {}
	check = (model: Readonly<Model>) => model.codes.length > 0;
	async run(model: Model): Promise<void> {
		await claim(model, model.codes[this.pick % model.codes.length]!.code, `${this}`);
	}
	toString = () => `claimIssued(${this.pick})`;
}

class ClaimInvented implements fc.AsyncCommand<Model, Real> {
	constructor(readonly code: string) {}
	check = () => true;
	async run(model: Model): Promise<void> {
		await claim(model, this.code, `${this}`);
	}
	toString = () => `claimInvented(${JSON.stringify(this.code)})`;
}

class IssueCliSession implements fc.AsyncCommand<Model, Real> {
	check = () => true;
	async run(model: Model): Promise<void> {
		const { token, session } = issueSession(AUTH_TEST_DATA_DIR, { method: "cli", client: { label: "lh", deviceType: "bot" } });
		model.clients.push({ name: `cli ${model.clients.length}`, token, sessionId: session.id, expiresAt: model.now + CLI_SESSION_TTL_MS, revoked: false });
	}
	toString = () => "issueCliSession";
}

class Unpair implements fc.AsyncCommand<Model, Real> {
	constructor(readonly pick: number) {}
	check = (model: Readonly<Model>) => model.clients.length > 0;
	async run(model: Model): Promise<void> {
		const client = model.clients[this.pick % model.clients.length]!;
		revokeSession(AUTH_TEST_DATA_DIR, client.sessionId);
		client.revoked = true;
	}
	toString = () => `unpair(${this.pick})`;
}

class Advance implements fc.AsyncCommand<Model, Real> {
	constructor(readonly ms: number) {}
	check = () => true;
	async run(model: Model, real: Real): Promise<void> {
		model.now += this.ms;
		real.setTime(model.now);
	}
	toString = () => `advance(${this.ms})`;
}

class ClientRequest implements fc.AsyncCommand<Model, Real> {
	constructor(readonly pick: number, readonly bearer: boolean) {}
	check = (model: Readonly<Model>) => model.clients.length > 0;
	async run(model: Model): Promise<void> {
		const client = model.clients[this.pick % model.clients.length]!;
		assert.equal(gate(client.token, this.bearer), live(model, client) ? "passed" : 401, `${this}: ${describeClient(model, client)}`);
	}
	toString = () => `request(${this.pick}, ${this.bearer ? "bearer" : "cookie"})`;
}

class StrangerRequest implements fc.AsyncCommand<Model, Real> {
	constructor(readonly token: string, readonly bearer: boolean) {}
	check = () => true;
	async run(): Promise<void> {
		assert.equal(gate(this.token, this.bearer), 401, `${this}`);
	}
	toString = () => `strangerRequest(${JSON.stringify(this.token)}, ${this.bearer ? "bearer" : "cookie"})`;
}

class ForgedRequest implements fc.AsyncCommand<Model, Real> {
	constructor(readonly pick: number, readonly signature: Uint8Array, readonly bearer: boolean) {}
	check = (model: Readonly<Model>) => model.clients.length > 0;
	async run(model: Model): Promise<void> {
		const client = model.clients[this.pick % model.clients.length]!;
		const claims = { v: 1, kind: "session", sid: client.sessionId, iat: START, exp: Date.parse("9999-12-31T23:59:59.999Z") };
		const token = `${Buffer.from(JSON.stringify(claims)).toString("base64url")}.${Buffer.from(this.signature).toString("base64url")}`;
		assert.equal(gate(token, this.bearer), 401, `${this}: ${describeClient(model, client)}`);
	}
	toString = () => `forgedRequest(${this.pick}, ${this.bearer ? "bearer" : "cookie"})`;
}

const pick = fc.nat({ max: 15 });
const inventedCode = fc.string({ unit: fc.constantFrom(...PAIRING_CODE_ALPHABET), minLength: PAIRING_CODE_LENGTH, maxLength: PAIRING_CODE_LENGTH });
const TTL_EDGES = [...new Set([PAIRING_TTL_MS, CLI_SESSION_TTL_MS].flatMap((ttl) => [ttl - 1, ttl, ttl + 1]))];
const step = fc.oneof(
	{ arbitrary: fc.constantFrom(...TTL_EDGES), weight: 3 },
	{ arbitrary: fc.constantFrom(1, 30_000, LAST_SEEN_INTERVAL_MS, DAY_MS, 31 * DAY_MS), weight: 1 },
	{ arbitrary: fc.integer({ min: 0, max: 2 * PAIRING_TTL_MS }), weight: 1 },
);
const cliEdges: Iterable<fc.AsyncCommand<Model, Real>>[] = [false, true].flatMap((bearer) => [CLI_SESSION_TTL_MS - 1, CLI_SESSION_TTL_MS, CLI_SESSION_TTL_MS + 1].map((ms) =>
	[new IssueCliSession(), new Advance(ms), new ClientRequest(0, bearer)]));
const pairingEdges: Iterable<fc.AsyncCommand<Model, Real>>[] = [PAIRING_TTL_MS - 1, PAIRING_TTL_MS, PAIRING_TTL_MS + 1].map((ms) =>
	[new CreateCode(), new Advance(ms), new ClaimIssued(0)]);
const strangerToken = fc.oneof(fc.stringMatching(/^[A-Za-z0-9_-]{1,40}\.[A-Za-z0-9_-]{1,60}$/), fc.stringMatching(/^[A-Za-z0-9_.-]{1,80}$/));

const commands = [
	fc.constant(new CreateCode()),
	pick.map((index) => new ClaimIssued(index)),
	inventedCode.map((code) => new ClaimInvented(code)),
	fc.constant(new IssueCliSession()),
	pick.map((index) => new Unpair(index)),
	step.map((ms) => new Advance(ms)),
	fc.tuple(pick, fc.boolean()).map(([index, bearer]) => new ClientRequest(index, bearer)),
	fc.tuple(strangerToken, fc.boolean()).map(([token, bearer]) => new StrangerRequest(token, bearer)),
	fc.tuple(pick, fc.uint8Array({ minLength: 32, maxLength: 32 }), fc.boolean()).map(([index, signature, bearer]) => new ForgedRequest(index, signature, bearer)),
];

function forgetEveryLogin(): void {
	for (const file of ["sessions.json", "pairing.json"]) fs.rmSync(path.join(authDir(AUTH_TEST_DATA_DIR), file), { force: true });
}

describe("remote access needs pairing and a valid session (INV-REMOTE-1)", () => {
	it("random sequences of pairing, unpairing, session expiry and requests never return learner data to an unpaired or expired client", async (t) => {
		t.mock.timers.enable({ apis: ["Date"], now: START });
		const real: Real = { setTime: (now) => t.mock.timers.setTime(now) };
		await fc.assert(
			fc.asyncProperty(fc.commands(commands, { maxCommands: 40 }), async (sequence) => {
				forgetEveryLogin();
				real.setTime(START);
				await fc.asyncModelRun(() => ({ model: { now: START, codes: [], clients: [] }, real }), sequence);
			}),
			{ seed: 4607, numRuns: 150, examples: [...cliEdges, ...pairingEdges].map((sequence) => [sequence]) },
		);
	});
});
