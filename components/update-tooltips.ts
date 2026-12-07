// Ported from T3 Code (github.com/pingdotgg/t3code) at df09ced7. MIT License, Copyright (c) 2026 T3 Tools Inc. See THIRD_PARTY_NOTICES.md.
import type { UpdateState } from "@/components/settings/update-settings";

export function retryTooltip(state: UpdateState): string | null {
	const offered = state.downloadedVersion ?? state.availableVersion ?? null;
	if (state.notAppliedVersion && (state.status === "available" || state.status === "downloaded") && offered === state.notAppliedVersion) {
		return `Update ${state.notAppliedVersion} did not apply. Click to retry.`;
	}
	if ((state.status === "available" || state.status === "error") && state.errorContext === "download" && state.availableVersion) {
		return `Download failed for ${state.availableVersion}. Click to retry.`;
	}
	if (state.status === "error") {
		if (state.errorContext === "install" && state.downloadedVersion) return `Install failed for ${state.downloadedVersion}. Click to retry.`;
		if (state.downloadedVersion) return `Update ${state.downloadedVersion} downloaded. Click to restart and install.`;
	}
	return null;
}

export const PREPARING_LABEL = "Preparing update";

export function downloadingTooltip(percent: number | null | undefined): string {
	return typeof percent === "number" && Number.isFinite(percent) ? `Downloading update (${Math.floor(percent)}%)` : "Downloading update";
}

export function updateButtonTooltip(state: UpdateState): string {
	const retry = retryTooltip(state);
	if (retry) return retry;
	switch (state.status) {
		case "available": {
			const version = state.availableVersion ?? state.version;
			return version ? `Update ${version} ready to download` : "Update available ready to download";
		}
		case "downloading": return state.preparing ? PREPARING_LABEL : downloadingTooltip(state.downloadPercent);
		case "downloaded": {
			const version = state.downloadedVersion ?? state.availableVersion ?? state.version;
			return version ? `Update ${version} downloaded. Click to restart and install.` : "Update ready downloaded. Click to restart and install.";
		}
		case "error": return state.message ?? "Update failed";
		default: return "Up to date";
	}
}
