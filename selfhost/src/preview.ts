import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import type { LhConfig } from "./config.ts";
import { DEFAULT_FEED_URL } from "./release.ts";

export function parsePrNumber(value: string | undefined): number | undefined {
	const match = /^#?([1-9]\d{0,8})$/.exec(value ?? "");
	return match ? Number(match[1]) : undefined;
}

export function previewFeedUrl(pr: number, nightlyFeedUrl: string = DEFAULT_FEED_URL): string {
	const match = /^(.*\/)nightly\/latest\.json$/.exec(nightlyFeedUrl);
	if (!match) throw new Error(`Can't find previews next to the feed ${nightlyFeedUrl}; pass --feed-url.`);
	return `${match[1]}preview-pr-${pr}/latest.json`;
}

export function previewHome(home: string, pr: number): string {
	return path.join(home, "previews", `pr-${pr}`);
}

export function previewLockPath(home: string, pr: number): string {
	return path.join(home, "previews", `pr-${pr}.lock`);
}

export function previewPidPath(home: string, pr: number): string {
	return path.join(home, "previews", `pr-${pr}.pid`);
}

export function processStartTime(pid: number): string | undefined {
	const ps = spawnSync("ps", ["-o", "lstart=", "-p", String(pid)], { encoding: "utf8", env: { ...process.env, LC_ALL: "C", TZ: "UTC0" } });
	return (ps.status === 0 && ps.stdout.trim()) || undefined;
}

export function isPreviewServer(
	pid: number,
	pHome: string,
	started: string | undefined,
	{ platform = process.platform, startTime = processStartTime }: { platform?: string; startTime?: (pid: number) => string | undefined } = {},
): boolean {
	if (platform === "linux") {
		try { return fs.readFileSync(`/proc/${pid}/environ`, "utf8").split("\0").includes(`LH_HOME=${pHome}`); } catch { return false; }
	}
	return started !== undefined && startTime(pid) === started;
}

export function previewServeMarker(home: string, pr: number): string {
	return path.join(home, "previews", `pr-${pr}.serve`);
}

export function previewConfig(real: LhConfig, port?: number): LhConfig {
	const local = port ?? real.port + 1;
	const tsPort = real.tailscale.port + (local - real.port);
	const tailscale = real.tailscale.enabled && real.tailscale.hostname && tsPort > 0 && tsPort < 65536 && tsPort !== real.tailscale.port
		? { enabled: true, port: tsPort, hostname: real.tailscale.hostname }
		: { enabled: false, port: tsPort };
	return {
		port: local,
		tailscale,
		...(real.chromePath ? { chromePath: real.chromePath } : {}),
	};
}

export const PREVIEW_START = `data:text/javascript,${encodeURIComponent(
	'import { readFileSync } from "node:fs"; if (readFileSync(0, "utf8") !== "start") process.exit(1);',
)}`;
