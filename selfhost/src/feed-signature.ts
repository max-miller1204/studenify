import { createHash, createPrivateKey, createPublicKey, sign, verify, type KeyObject } from "node:crypto";
import { TRUSTED_FEED_KEYS, type TrustedFeedKey } from "./trusted-keys.ts";
import { releaseTrack } from "./version-order.ts";

export const SIGNATURE_ASSET = "latest.json.sig";
export const signatureUrl = (feedUrl: string): string => `${feedUrl}.sig`;

export const UPDATE_TRACK = "nightly";
export const FEED_MAX_BYTES = 1024 * 1024;
export const SIGNATURE_MAX_BYTES = 1024;
export const CLOCK_SKEW_MS = 24 * 60 * 60 * 1000;
export const STALE_FEED_MS = 7 * 24 * 60 * 60 * 1000;

export type RefusalCode = "no-signature" | "unknown-key" | "bad-signature" | "hash-mismatch" | "preview-version" | "malformed";

export const REFUSAL_LABELS: Record<RefusalCode, string> = {
	"no-signature": "no signature",
	"unknown-key": "unknown key",
	"bad-signature": "bad signature",
	"hash-mismatch": "hash mismatch",
	"preview-version": "preview version",
	malformed: "malformed",
};

export class FeedRefusal extends Error {
	readonly code: RefusalCode;
	constructor(code: RefusalCode, detail: string) {
		super(`Update refused (${REFUSAL_LABELS[code]}): ${detail}`);
		this.name = "FeedRefusal";
		this.code = code;
	}
}

export const isFeedRefusal = (error: unknown): error is FeedRefusal => error instanceof FeedRefusal;

export interface FeedKey {
	id: string;
	name: string;
	key: KeyObject;
}

export function keyIdOf(publicKey: KeyObject): string {
	return createHash("sha256").update(publicKey.export({ type: "spki", format: "der" })).digest("hex").slice(0, 16);
}

export function loadFeedKeys(list: readonly TrustedFeedKey[]): FeedKey[] {
	return list.map(({ name, publicKeyPem }) => {
		const key = createPublicKey(publicKeyPem);
		if (key.asymmetricKeyType !== "ed25519") throw new Error(`Trusted feed key ${name} is not an Ed25519 key.`);
		return { id: keyIdOf(key), name, key };
	});
}

let builtIn: FeedKey[] | undefined;
export function trustedFeedKeys(): FeedKey[] {
	builtIn ??= loadFeedKeys(TRUSTED_FEED_KEYS);
	return builtIn;
}

const SIGNATURE_LINE = /^ed25519 ([0-9a-f]{16}) ([A-Za-z0-9+/]{86}==)$/;

export function formatSignature(keyId: string, signature: Buffer): string {
	return `ed25519 ${keyId} ${signature.toString("base64")}\n`;
}

export function signFeedBytes(bytes: Uint8Array, privateKey: KeyObject | string): string {
	const key = typeof privateKey === "string" ? createPrivateKey(privateKey) : privateKey;
	return formatSignature(keyIdOf(createPublicKey(key)), sign(null, bytes, key));
}

export function verifyFeedSignature(bytes: Uint8Array, signature: string | undefined, keys: readonly FeedKey[] = trustedFeedKeys()): FeedKey {
	if (signature === undefined) throw new FeedRefusal("no-signature", `the update feed has no ${SIGNATURE_ASSET}.`);
	if (Buffer.byteLength(signature) > SIGNATURE_MAX_BYTES) throw new FeedRefusal("malformed", `${SIGNATURE_ASSET} is too large.`);
	const match = SIGNATURE_LINE.exec(signature.trim());
	if (!match) throw new FeedRefusal("malformed", `${SIGNATURE_ASSET} is not an Ed25519 feed signature.`);
	const [, keyId, encoded] = match as unknown as [string, string, string];
	const key = keys.find((candidate) => candidate.id === keyId);
	if (!key) throw new FeedRefusal("unknown-key", `the update feed is signed by key ${keyId}, which this install doesn't trust.`);
	let valid = false;
	try {
		valid = verify(null, bytes, key.key, Buffer.from(encoded, "base64"));
	} catch {
		valid = false;
	}
	if (!valid) throw new FeedRefusal("bad-signature", `the update feed's signature doesn't match its contents (key ${key.name} ${keyId}).`);
	return key;
}

export function checkUpdateTrack(version: string, track: string): void {
	if (track !== UPDATE_TRACK || releaseTrack(version) !== UPDATE_TRACK) {
		throw new FeedRefusal("preview-version", `${version} (track "${track}") is not a nightly; only \`lh preview\` runs previews.`);
	}
}

export function checkSignedAt(signedAt: unknown, now: number): string {
	const at = typeof signedAt === "string" ? Date.parse(signedAt) : Number.NaN;
	if (typeof signedAt !== "string" || !Number.isFinite(at)) throw new FeedRefusal("malformed", "the update feed has no valid signedAt.");
	if (at - now > CLOCK_SKEW_MS) {
		throw new FeedRefusal("malformed", `the update feed was signed at ${signedAt}, more than a day ahead of this machine's clock. Check the clock.`);
	}
	return signedAt;
}

export function staleFeedWarning(signedAt: string | undefined, now: number): string | null {
	const at = signedAt ? Date.parse(signedAt) : Number.NaN;
	if (!Number.isFinite(at) || now - at <= STALE_FEED_MS) return null;
	const days = Math.floor((now - at) / (24 * 60 * 60 * 1000));
	return `The newest signed update feed is ${days} days old (signed ${signedAt}). Updates may be blocked: no newer signed nightly has reached this install.`;
}
