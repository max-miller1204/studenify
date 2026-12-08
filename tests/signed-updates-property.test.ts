import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, createPrivateKey, createPublicKey, sign } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, describe, it } from "node:test";
import { pathToFileURL } from "node:url";
import fc from "fast-check";
import { formatSignature, keyIdOf, loadFeedKeys } from "../selfhost/src/feed-signature.ts";
import { layout } from "../selfhost/src/paths.ts";
import { activationProblem, readProvenance, stageVersion, verifyFeedBytes } from "../selfhost/src/release.ts";
import { feedBytes, nightlyFeed, testKeys } from "../selfhost/tests/signed-feeds.ts";

const VERSION = "0.7.0-nightly.20261201.1";
const NOW = Date.parse("2026-12-01T12:00:00.000Z");
const ARCH = "linux-x64";
const KEY_NAMES = ["current", "spare", "unknown"] as const;
const TRUSTED_NAMES = ["current", "spare"] as const;
type KeyName = (typeof KEY_NAMES)[number];

const work = fs.mkdtempSync(path.join(os.tmpdir(), "lh-signed-updates-property-"));
after(() => fs.rmSync(work, { recursive: true, force: true }));

function buildArchive(dir: string, version: string): Buffer {
	const stage = fs.mkdtempSync(path.join(dir, "stage-"));
	fs.mkdirSync(path.join(stage, "node", "bin"), { recursive: true });
	fs.writeFileSync(path.join(stage, "node", "bin", "node"), "#!/bin/sh\n");
	fs.mkdirSync(path.join(stage, "server"), { recursive: true });
	fs.writeFileSync(path.join(stage, "server", "server.js"), `export const version = "${version}";\n`);
	fs.writeFileSync(path.join(stage, "VERSION"), `${version}\n`);
	const file = path.join(dir, `lh-${version}.tar.gz`);
	execFileSync("tar", ["-czf", file, "-C", stage, "."]);
	fs.rmSync(stage, { recursive: true, force: true });
	return fs.readFileSync(file);
}

const archive = buildArchive(work, VERSION);
const served = path.join(work, "served.tar.gz");
const feed = feedBytes(nightlyFeed(VERSION, {
	[ARCH]: { url: pathToFileURL(served).href, sha256: createHash("sha256").update(archive).digest("hex") },
}, { signedAt: "2026-12-01T00:00:00.000Z" }));

const keyId = (name: KeyName) => keyIdOf(createPublicKey(testKeys[name].publicKeyPem));
const rawSignature = (bytes: Buffer, signer: KeyName) => sign(null, bytes, createPrivateKey(testKeys[signer].privateKeyPem));
const trustedKeys = (names: readonly KeyName[]) => loadFeedKeys(names.map((name) => ({ name, publicKeyPem: testKeys[name].publicKeyPem })));
const honestSignature = rawSignature(feed, "current");

interface Attempt {
	feed: Buffer;
	signature: string;
	trusted: readonly KeyName[];
	archive: Buffer;
}

const honest: Attempt = { feed, signature: formatSignature(keyId("current"), honestSignature), trusted: TRUSTED_NAMES, archive };

function safeReaddir(dir: string): string[] {
	try { return fs.readdirSync(dir); } catch { return []; }
}

async function install(input: Attempt): Promise<{ refused: boolean; activatable: string[]; recorded: string[] }> {
	const home = fs.mkdtempSync(path.join(work, "home-"));
	fs.writeFileSync(served, input.archive);
	const versions = new Set([VERSION]);
	let refused = false;
	try {
		const verified = verifyFeedBytes(input.feed, input.signature, { keys: trustedKeys(input.trusted), now: NOW });
		versions.add(verified.version);
		await stageVersion(home, verified, ARCH);
	} catch {
		refused = true;
	}
	for (const entry of safeReaddir(layout(home).versions)) versions.add(entry);
	const activatable = [...versions].filter((version) => activationProblem(home, version) === undefined);
	const recorded = [...versions].filter((version) => readProvenance(home, version) !== undefined);
	fs.rmSync(home, { recursive: true, force: true });
	return { refused, activatable, recorded };
}

type Edit =
	| { kind: "flip"; at: number; mask: number }
	| { kind: "insert"; at: number; byte: number }
	| { kind: "delete"; at: number };

const flip = fc.record({ kind: fc.constant("flip" as const), at: fc.nat(), mask: fc.integer({ min: 1, max: 255 }) });
const edit: fc.Arbitrary<Edit> = fc.oneof(
	flip,
	fc.record({ kind: fc.constant("insert" as const), at: fc.nat(), byte: fc.oneof(fc.constantFrom(0x20, 0x0a, 0x09, 0x30, 0x7d), fc.integer({ min: 0, max: 255 })) }),
	fc.record({ kind: fc.constant("delete" as const), at: fc.nat() }),
);

function applyEdits(data: Buffer, edits: readonly Edit[]): Buffer {
	let out = Buffer.from(data);
	for (const change of edits) {
		if (change.kind === "insert") {
			const at = change.at % (out.length + 1);
			out = Buffer.concat([out.subarray(0, at), Buffer.from([change.byte]), out.subarray(at)]);
		} else if (out.length > 0) {
			const at = change.at % out.length;
			if (change.kind === "flip") out[at] = (out[at] ?? 0) ^ change.mask;
			else out = Buffer.concat([out.subarray(0, at), out.subarray(at + 1)]);
		}
	}
	return out;
}

type Change =
	| { target: "feed"; edits: Edit[] }
	| { target: "signature"; edits: Edit[] }
	| { target: "signature"; replacement: Uint8Array }
	| { target: "key"; signer: KeyName; claimed: KeyName; trusted: KeyName[] }
	| { target: "archive"; edits: Edit[] };

const change: fc.Arbitrary<Change> = fc.oneof(
	fc.record({ target: fc.constant("feed" as const), edits: fc.array(edit, { minLength: 1, maxLength: 3 }) }),
	fc.record({ target: fc.constant("signature" as const), edits: fc.array(flip, { minLength: 1, maxLength: 3 }) }),
	fc.record({ target: fc.constant("signature" as const), replacement: fc.uint8Array({ minLength: 64, maxLength: 64 }) }),
	fc.record({ target: fc.constant("key" as const), signer: fc.constantFrom(...KEY_NAMES), claimed: fc.constantFrom(...KEY_NAMES), trusted: fc.subarray([...TRUSTED_NAMES]) }),
	fc.record({ target: fc.constant("archive" as const), edits: fc.array(edit, { minLength: 1, maxLength: 3 }) }),
);

function changed(input: Change): Attempt | undefined {
	if (input.target === "feed") {
		const bytes = applyEdits(feed, input.edits);
		return bytes.equals(feed) ? undefined : { ...honest, feed: bytes };
	}
	if (input.target === "archive") {
		const bytes = applyEdits(archive, input.edits);
		return bytes.equals(archive) ? undefined : { ...honest, archive: bytes };
	}
	if (input.target === "signature") {
		const bytes = "edits" in input ? applyEdits(honestSignature, input.edits) : Buffer.from(input.replacement);
		return bytes.equals(honestSignature) ? undefined : { ...honest, signature: formatSignature(keyId("current"), bytes) };
	}
	const unchanged = input.signer === input.claimed && input.trusted.includes(input.signer);
	return unchanged ? undefined : { ...honest, signature: formatSignature(keyId(input.claimed), rawSignature(feed, input.signer)), trusted: input.trusted };
}

describe("signed self-host updates (INV-UPDATE-1)", () => {
	it("the unchanged feed, signature, keys and archive activate the version", async () => {
		assert.deepEqual(await install(honest), { refused: false, activatable: [VERSION], recorded: [VERSION] });
	});

	it("any change to the feed bytes, the signature, the key or the archive never leads to an activated version", async () => {
		await fc.assert(
			fc.asyncProperty(change, async (input) => {
				const attempt = changed(input);
				fc.pre(attempt !== undefined);
				assert.deepEqual(await install(attempt), { refused: true, activatable: [], recorded: [] });
			}),
			{ seed: 20261201, numRuns: 400 },
		);
	});
});
