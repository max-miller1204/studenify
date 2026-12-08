"use strict";

const RELEASED_AT = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2}))?$/;
const MAX_RELEASED_AT_LENGTH = 40;
const PRERELEASE_BUILD_DAY = /-(?:nightly|preview)\.(\d{4})(\d{2})(\d{2})\.\d+$/;

/**
 * @param {unknown} value
 * @returns {string | undefined}
 */
function readableReleasedAt(value) {
	return typeof value === "string" && value.length <= MAX_RELEASED_AT_LENGTH && RELEASED_AT.test(value) && Number.isFinite(Date.parse(value)) ? value : undefined;
}

/**
 * @param {string} version
 * @returns {string | undefined}
 */
function buildDayOf(version) {
	const day = PRERELEASE_BUILD_DAY.exec(version);
	return day ? `${day[1]}-${day[2]}-${day[3]}` : undefined;
}

/**
 * @param {unknown} own
 * @param {string} version
 * @param {{ version: string, releasedAt?: unknown }} [offered]
 * @returns {string | undefined}
 */
function noteReleasedAt(own, version, offered) {
	return readableReleasedAt(own) ?? (offered && offered.version === version ? readableReleasedAt(offered.releasedAt) : undefined) ?? buildDayOf(version);
}

module.exports = { MAX_RELEASED_AT_LENGTH, readableReleasedAt, buildDayOf, noteReleasedAt };
