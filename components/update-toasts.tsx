// Adapted from T3 Code (github.com/pingdotgg/t3code) at df09ced7. MIT License, Copyright (c) 2026 T3 Tools Inc. See THIRD_PARTY_NOTICES.md.
"use client";

import { useEffect, useRef } from "react";
import { APP_VERSION } from "@/components/app-info";
import { useUpdateState } from "@/components/settings/update-settings";
import {
	CHECK_ERROR,
	CHECK_FAILED_TITLE,
	CHECK_UNAVAILABLE,
	DOWNLOAD_FAILED_TITLE,
	DOWNLOAD_START_FAILED_TITLE,
	INSTALL_FAILED_LINE,
	INSTALL_FAILED_TITLE,
	NOT_APPLIED_TITLE,
	notAppliedLine,
	showUpdateDownloadedToast,
	showUpdateErrorToast,
	showUpdateEverythingResult,
	UNEXPECTED_ERROR,
	UPDATE_DOWNLOADED_LINE,
	UPDATE_DOWNLOADED_TITLE,
} from "@/components/update-toast-helpers";

export {
	CHECK_ERROR,
	CHECK_FAILED_TITLE,
	CHECK_UNAVAILABLE,
	DOWNLOAD_FAILED_TITLE,
	DOWNLOAD_START_FAILED_TITLE,
	INSTALL_FAILED_LINE,
	INSTALL_FAILED_TITLE,
	NOT_APPLIED_TITLE,
	notAppliedLine,
	showUpdateDownloadedToast,
	showUpdateErrorToast,
	showUpdateEverythingResult,
	UNEXPECTED_ERROR,
	UPDATE_DOWNLOADED_LINE,
	UPDATE_DOWNLOADED_TITLE,
};

export function UpdateLaunchNotice({ current = APP_VERSION }: { current?: string } = {}) {
	const { state, transport } = useUpdateState();
	const desktop = transport === "desktop";
	const notApplied = desktop ? state?.notAppliedVersion : undefined;
	const installFailed = desktop ? state?.installFailedNotice : undefined;
	const installFailedLine = state?.installFailedNoticeMessage;
	const line = useRef(installFailedLine);
	line.current = installFailedLine;
	useEffect(() => {
		if (!notApplied) return;
		return showNotice(`not-applied:${notApplied}`, () => showUpdateErrorToast(NOT_APPLIED_TITLE, notAppliedLine(current, notApplied)));
	}, [notApplied, current]);
	useEffect(() => {
		if (!installFailed) return;
		return showNotice(`install-failed:${installFailed}`, () => showUpdateErrorToast(INSTALL_FAILED_TITLE, line.current ?? INSTALL_FAILED_LINE));
	}, [installFailed]);
	return null;
}

const pageHidden = () => document.visibilityState === "hidden";

function showNotice(key: string, show: () => void): () => void {
	let live = true;
	let claimed = false;
	const reveal = () => {
		if (!live || pageHidden()) return;
		document.removeEventListener("visibilitychange", reveal);
		show();
		void window.lh?.ackUpdateNotice?.(key)?.catch?.(() => {});
	};
	const attempt = () => {
		if (!live || claimed || pageHidden()) return;
		claimed = true;
		document.removeEventListener("visibilitychange", attempt);
		void claim(key).then((first) => {
			if (!first || !live) return;
			if (pageHidden()) document.addEventListener("visibilitychange", reveal);
			else reveal();
		});
	};
	document.addEventListener("visibilitychange", attempt);
	attempt();
	return () => {
		live = false;
		document.removeEventListener("visibilitychange", attempt);
		document.removeEventListener("visibilitychange", reveal);
	};
}

async function claim(key: string): Promise<boolean> {
	try {
		return (await window.lh?.claimUpdateNotice?.(key)) === true;
	} catch {
		return false;
	}
}
