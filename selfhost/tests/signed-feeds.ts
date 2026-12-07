import { loadFeedKeys, signFeedBytes } from "../src/feed-signature.ts";
import { verifyFeedBytes, type LatestFeed } from "../src/release.ts";
import { generateTestKeys, trustedTestKeys, type TestKey } from "../scripts/test-keys.ts";

export const testKeys = generateTestKeys();
export const trusted = loadFeedKeys(trustedTestKeys(testKeys));

export function nightlyFeed(version: string, assets: LatestFeed["assets"], extra: Record<string, unknown> = {}): Record<string, unknown> {
	return {
		version, tag: `v${version}`, sha: "c0ffee", publishedAt: "2026-12-01T00:00:00Z", signedAt: new Date().toISOString(), track: "nightly",
		launcherProtocol: 1, minLauncherProtocol: 1, assets, notes: [], ...extra,
	};
}

export const feedBytes = (feed: unknown): Buffer => Buffer.from(`${JSON.stringify(feed, null, 2)}\n`);

export function signFeed(feed: unknown, key: TestKey = testKeys.current): { bytes: Buffer; signature: string } {
	const bytes = feedBytes(feed);
	return { bytes, signature: signFeedBytes(bytes, key.privateKeyPem) };
}

export function verifiedFeed(feed: unknown, key: TestKey = testKeys.current): LatestFeed {
	const { bytes, signature } = signFeed(feed, key);
	return verifyFeedBytes(bytes, signature, { keys: trusted });
}
