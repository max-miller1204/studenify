// Modeled on T3 Code (github.com/pingdotgg/t3code). MIT License, Copyright (c) 2026 T3 Tools Inc. See THIRD_PARTY_NOTICES.md.
export const LAUNCHER_PROTOCOL = 1;
export const MIN_LAUNCHER_PROTOCOL = 1;
export const FEED_SIGNATURES = 1;

export const EXIT_DATA_DIR_IN_USE = 78;
export const EXIT_RELAUNCH = 75;

export const ENV = {
	selfhost: "LH_SELFHOST",
	home: "LH_HOME",
	launcherProtocol: "LH_LAUNCHER_PROTOCOL",
	trialUpdateId: "LH_TRIAL_UPDATE_ID",
	feedUrl: "LH_FEED_URL",
	dataDir: "LH_DATA_DIR",
	authFile: "LH_AUTH_FILE",
	chromePath: "CHROME_PATH",
} as const;

export type ChildMessage =
	| { type: "request-update"; targetVersion: string }
	| { type: "prepared"; updateId: string };

export type ParentMessage =
	| { type: "update-accepted"; updateId: string }
	| { type: "update-rejected"; reason: string }
	| { type: "committed"; updateId: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

export function parseChildMessage(value: unknown): ChildMessage | undefined {
	if (!isRecord(value)) return undefined;
	if (value.type === "request-update" && typeof value.targetVersion === "string") {
		return { type: "request-update", targetVersion: value.targetVersion };
	}
	if (value.type === "prepared" && typeof value.updateId === "string") {
		return { type: "prepared", updateId: value.updateId };
	}
	return undefined;
}

export function parseParentMessage(value: unknown): ParentMessage | undefined {
	if (!isRecord(value)) return undefined;
	if (value.type === "update-accepted" && typeof value.updateId === "string") {
		return { type: "update-accepted", updateId: value.updateId };
	}
	if (value.type === "update-rejected" && typeof value.reason === "string") {
		return { type: "update-rejected", reason: value.reason };
	}
	if (value.type === "committed" && typeof value.updateId === "string") {
		return { type: "committed", updateId: value.updateId };
	}
	return undefined;
}
