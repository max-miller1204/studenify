// Ported from T3 Code (github.com/pingdotgg/t3code) at df09ced7. MIT License, Copyright (c) 2026 T3 Tools Inc. See THIRD_PARTY_NOTICES.md.
"use strict";

const INSTALL_RECORD_FILE = "desktop-update-install.json";
const MAX_MESSAGE_LENGTH = 300;

const withVersion = (state) => ({ ...state, version: state.downloadedVersion ?? state.availableVersion ?? null });

const boundedMessage = (message) => {
	const text = typeof message === "string" ? message.trim() : "";
	return text ? text.slice(0, MAX_MESSAGE_LENGTH) : null;
};

function createInitialUpdateState() {
	return withVersion({
		status: "idle",
		revision: 0,
		availableVersion: null,
		downloadedVersion: null,
		releaseNotes: [],
		omittedReleaseCount: 0,
		downloadPercent: null,
		checkedAt: null,
		message: null,
		errorContext: null,
		canRetry: false,
	});
}

const isOffered = (state) => state.status === "available" || state.status === "downloaded";
const getCanRetryFromState = (state) => state.availableVersion !== null || state.downloadedVersion !== null;

function reduceOnCheckStart(state, checkedAt) {
	const hasDownloadedUpdate = state.downloadedVersion !== null;
	return withVersion({
		...state,
		status: "checking",
		checkedAt,
		releaseNotes: hasDownloadedUpdate ? state.releaseNotes : [],
		omittedReleaseCount: hasDownloadedUpdate ? state.omittedReleaseCount : 0,
		message: null,
		downloadPercent: hasDownloadedUpdate ? 100 : null,
		errorContext: null,
		canRetry: false,
	});
}

function reduceOnCheckFailure(state, message, checkedAt) {
	if (state.downloadedVersion !== null) {
		return withVersion({ ...state, status: "downloaded", message: null, checkedAt, downloadPercent: 100, errorContext: null, canRetry: true });
	}
	return withVersion({ ...state, status: "error", message: boundedMessage(message), checkedAt, downloadPercent: null, errorContext: "check", canRetry: true });
}

function reduceOnUpdateAvailable(state, version, checkedAt, releaseNotes = [], omittedReleaseCount = 0) {
	const isDownloadedVersion = state.downloadedVersion === version;
	const preserveReleaseNotes = isDownloadedVersion && releaseNotes.length === 0;
	return withVersion({
		...state,
		status: isDownloadedVersion ? "downloaded" : "available",
		availableVersion: version,
		downloadedVersion: isDownloadedVersion ? version : null,
		releaseNotes: preserveReleaseNotes ? state.releaseNotes : releaseNotes,
		omittedReleaseCount: preserveReleaseNotes ? state.omittedReleaseCount : omittedReleaseCount,
		downloadPercent: isDownloadedVersion ? 100 : null,
		checkedAt,
		message: null,
		errorContext: null,
		canRetry: isDownloadedVersion,
	});
}

function reduceOnNoUpdate(state, checkedAt) {
	if (state.downloadedVersion !== null) {
		return withVersion({ ...state, status: "downloaded", availableVersion: state.downloadedVersion, downloadPercent: 100, checkedAt, message: null, errorContext: null, canRetry: true });
	}
	return withVersion({
		...state,
		status: "up-to-date",
		availableVersion: null,
		downloadedVersion: null,
		releaseNotes: [],
		omittedReleaseCount: 0,
		downloadPercent: null,
		checkedAt,
		message: null,
		errorContext: null,
		canRetry: false,
	});
}

function reduceOnDownloadStart(state) {
	return withVersion({ ...state, status: "downloading", downloadPercent: 0, message: null, errorContext: null, canRetry: false });
}

function reduceOnDownloadFailure(state, message) {
	return withVersion({
		...state,
		status: state.availableVersion ? "available" : "error",
		message: boundedMessage(message),
		downloadPercent: null,
		errorContext: "download",
		canRetry: state.availableVersion !== null,
	});
}

function reduceOnDownloadProgress(state, percent) {
	return withVersion({ ...state, status: "downloading", downloadPercent: percent, message: null, errorContext: null, canRetry: false });
}

function reduceOnDownloadComplete(state, version) {
	return withVersion({ ...state, status: "downloaded", availableVersion: version, downloadedVersion: version, downloadPercent: 100, message: null, errorContext: null, canRetry: true });
}

function reduceOnInstallFailure(state, message) {
	return withVersion({ ...state, status: "downloaded", message: boundedMessage(message), errorContext: "install", canRetry: true });
}

function reduceOnUpdaterError(state, message, checkedAt) {
	return withVersion({ ...state, status: "error", message: boundedMessage(message), checkedAt, downloadPercent: null, errorContext: state.errorContext, canRetry: getCanRetryFromState(state) });
}

function resolveNotAppliedInstallVersion(record, appVersion) {
	if (!record || typeof record.fromVersion !== "string" || typeof record.targetVersion !== "string") return null;
	return record.fromVersion === appVersion && record.targetVersion !== appVersion ? record.targetVersion : null;
}

const hasInstallableDownload = (state) =>
	state.downloadedVersion !== null && (state.status === "downloaded" || (state.status === "error" && (state.errorContext === null || state.errorContext === "install")));

const hasDownloadableOffer = (state) =>
	state.status === "available" || (state.status === "error" && state.errorContext === "download" && state.availableVersion !== null);

function shouldReportDownloadProgress(current, next) {
	if (next === null) return false;
	if (current === null) return true;
	return Math.floor(next / 10) !== Math.floor(current / 10) || next === 100;
}

module.exports = {
	hasDownloadableOffer,
	shouldReportDownloadProgress,
	INSTALL_RECORD_FILE,
	createInitialUpdateState,
	isOffered,
	getCanRetryFromState,
	hasInstallableDownload,
	reduceOnCheckStart,
	reduceOnCheckFailure,
	reduceOnUpdateAvailable,
	reduceOnNoUpdate,
	reduceOnDownloadStart,
	reduceOnDownloadFailure,
	reduceOnDownloadProgress,
	reduceOnDownloadComplete,
	reduceOnInstallFailure,
	reduceOnUpdaterError,
	resolveNotAppliedInstallVersion,
	withVersion,
};
