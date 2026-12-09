// Posts the e2e results of a finished CI run as one pull request comment, kept
// current. Used by .github/workflows/e2e-comment.yml, which runs the default
// branch's copy of this file after CI (workflow_run) and checks out nothing
// else, so no PR code runs here.
//
//   node e2e-comment.cjs
//
// Reads GH_TOKEN (actions: read, pull-requests: write), GH_REPO, PR_NUMBER,
// HEAD_SHA, RUN_ID, RUN_URL, RUN_ATTEMPT, RUN_CONCLUSION and RUNNER_TEMP.
//
// What each Standalone leg uploaded (e2e-summary-<attempt>-<platform>:
// summary.md from the e2e markdown reporter and ctrf.json from its ctrf
// reporter) is untrusted data. Each artifact is downloaded by its exact name
// into a folder of its own, and only two regular files are read from it,
// never through a link and only up to a size cap. A summary drops invalid
// UTF-8 and control characters, has its @ defused, and is cut to its share of
// GitHub's 65,536-character limit, with any fold, code block or HTML comment
// it leaves open closed so it cannot hide the next platform. A ctrf.json is
// parsed as JSON (a malformed one is skipped) and only its flaky tests' ids
// and names are used, the names cleaned the same way and quoted as code. A
// header built from GitHub's own metadata comes first, so nothing in a summary
// can stand in for it. The body goes to `gh` as a file, never as a shell word.
//
// After "Re-run failed jobs", only the legs that ran again upload under the
// new attempt, so each platform's artifact is the one from the attempt its
// Standalone job last ran on. A run for an older commit than the PR's head
// never touches the comment. Best effort: any error is a warning, and the
// process always exits 0.

const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

// The CI legs (`Standalone (<platform>)` in ci.yml), in the comment's order.
const PLATFORMS = ["linux-x64", "mac-arm64", "windows-x64"];
const MARKER = "<!-- learnharness-e2e-summary -->";
const BOT = "github-actions[bot]";

// GitHub's limit is 65,536 characters; counting bytes is stricter.
const LIMIT = 65_536;
const HEADER_BYTES = 1_000;
const FLAKY_BYTES = 6_000;
// The "and N more" line and the "No CTRF report from ..." note.
const NOTES_BYTES = 500;
const PLATFORM_BYTES = Math.floor((LIMIT - HEADER_BYTES - FLAKY_BYTES - NOTES_BYTES) / PLATFORMS.length);
const SUMMARY_READ_BYTES = 256 << 10;
const CTRF_BYTES = 16 << 20;
const ARTIFACT_BYTES = 4 << 20;
const NAME_CHARS = 200;
// More open <details> than this and the summary's own tags are escaped.
const MAX_CLOSERS = 20;

// A regular file's first limit + 1 bytes, or null: a link, a folder, a FIFO
// or a missing file is never read.
function readCapped(file, limit) {
	let fd;
	try {
		fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
	} catch {
		return null;
	}
	try {
		if (!fs.fstatSync(fd).isFile()) return null;
		const buffer = Buffer.alloc(limit + 1);
		let size = 0;
		while (size < buffer.length) {
			const read = fs.readSync(fd, buffer, size, buffer.length - size, null);
			if (read === 0) break;
			size += read;
		}
		return buffer.subarray(0, size);
	} catch {
		return null;
	} finally {
		fs.closeSync(fd);
	}
}

// Text without invalid UTF-8 or lone surrogates (dropped, not replaced) and
// without control characters other than tab and newline.
function clean(input) {
	const text = Buffer.isBuffer(input) ? new TextDecoder("utf-8").decode(input) : String(input).toWellFormed();
	return text.replace(/[�\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g, "");
}

// A zero-width space after every @, so nothing mentions anyone.
function defuse(text) {
	return text.replace(/@(?!​)/g, "@​");
}

// text cut to at most `limit` UTF-8 bytes on a character boundary, at its last
// newline when that keeps at least half. Returns [text, cut].
function fit(text, limit) {
	const bytes = Buffer.from(text, "utf8");
	if (bytes.length <= limit) return [text, false];
	let end = Math.max(limit, 0);
	while (end > 0 && (bytes[end] & 0xc0) === 0x80) end--;
	let out = bytes.subarray(0, end).toString("utf8");
	const newline = out.lastIndexOf("\n");
	if (newline >= out.length / 2) out = out.slice(0, newline + 1);
	// A cut between an @ and its zero-width space leaves a bare @.
	if (out.endsWith("@")) out = out.slice(0, -1);
	return [out, true];
}

// The fence (its exact run of ` or ~) of a code block left open, or "".
function openFence(text) {
	let open = "";
	for (const line of text.split("\n")) {
		const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
		if (!match) continue;
		const [, fence, rest] = match;
		if (!open) {
			// An info string after backticks may not hold a backtick.
			if (fence[0] === "`" && rest.includes("`")) continue;
			open = fence;
		} else if (fence[0] === open[0] && fence.length >= open.length && rest.trim() === "") {
			open = "";
		}
	}
	return open;
}

const openDetails = (text) => (text.match(/<details\b/gi)?.length ?? 0) - (text.match(/<\/details\s*>/gi)?.length ?? 0);
const escapeDetails = (text) => text.replace(/<(\/?details)\b/gi, "&lt;$1");

// The lines that close what `text` leaves open: its code block, its HTML
// comment and its folds.
function closers(text) {
	const tail = [];
	const fence = openFence(text);
	if (fence) tail.push(fence);
	if (text.lastIndexOf("<!--") > text.lastIndexOf("-->")) tail.push("-->");
	for (let i = Math.max(openDetails(text), 0); i > 0; i--) tail.push("</details>");
	return tail;
}

const bytesOf = (lines) => Buffer.byteLength(lines.join("\n"), "utf8") + 1;

// One platform's summary, cleaned, cut and closed, within `budget` bytes
// (counting a newline after each line). Returns its lines.
function summaryLines(raw, { budget, report }) {
	const text = defuse(clean(raw));
	const note = ["", `_Cut to fit one comment; the whole report is in the ${report} artifact._`];
	let limit = budget - bytesOf(note);
	for (let round = 0; round < 6 && limit > 0; round++) {
		let [body, cut] = fit(text, limit);
		if (openDetails(body) > MAX_CLOSERS) body = escapeDetails(body);
		const lines = [body.replace(/\n+$/, ""), ...closers(body), ...(cut ? note : [])];
		const over = bytesOf(lines) - budget;
		if (over <= 0) return lines;
		limit -= over;
	}
	return [`The summary could not be cut to fit; it is in the ${report} artifact.`];
}

// A flaky test's label: one line, clipped, quoted as code by the caller.
function testLabel(name) {
	let text = clean(name).split(/\s+/).filter(Boolean).join(" ");
	if (text.length > NAME_CHARS) text = `${text.slice(0, NAME_CHARS)}...`;
	return defuse(text.replace(/`/g, "'")) || "(no name)";
}

// ctrf.json's tests, or null when it is unreadable or not CTRF-shaped.
function ctrfTests(data) {
	if (data == null || data.length > CTRF_BYTES) return null;
	let parsed;
	try {
		parsed = JSON.parse(new TextDecoder("utf-8").decode(data));
	} catch {
		return null;
	}
	const tests = parsed?.results?.tests;
	return Array.isArray(tests) ? tests : null;
}

// [{ label, platforms }] sorted by label: each flaky test once, keyed by its
// CTRF testId (its name when it has none).
function flakyTests(reports) {
	const byKey = new Map();
	for (const [platform, tests] of reports) {
		for (const test of tests) {
			if (test === null || typeof test !== "object" || test.flaky !== true || typeof test.name !== "string") continue;
			const key = typeof test.testId === "string" && test.testId !== "" ? `id:${test.testId}` : `name:${test.name}`;
			if (!byKey.has(key)) byKey.set(key, { label: testLabel(test.name), platforms: [] });
			const entry = byKey.get(key);
			if (!entry.platforms.includes(platform)) entry.platforms.push(platform);
		}
	}
	return [...byKey.values()].sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
}

// The comment's body. legs: { [platform]: { summary: Buffer|null,
// ctrf: Buffer|null, attempt, report } }. Returns { body, results }, where
// results is false when no leg left a summary or a readable CTRF report.
function composeBody({ legs, headSha, runUrl, runAttempt, conclusion, platforms = PLATFORMS }) {
	const out = [MARKER, `**e2e** for commit \`${headSha.slice(0, 7)}\`, [CI run](${runUrl}) attempt ${runAttempt}, conclusion: ${conclusion}`, ""];
	const reports = [];
	for (const platform of platforms) {
		const tests = ctrfTests(legs[platform]?.ctrf);
		if (tests) reports.push([platform, tests]);
	}
	const summaries = new Map();
	for (const platform of platforms) {
		const raw = legs[platform]?.summary;
		if (raw && clean(raw).trim()) summaries.set(platform, raw);
	}
	if (reports.length === 0 && summaries.size === 0) {
		return { body: `${out.join("\n")}\nNo e2e summary was written for this run.\n`, results: false };
	}

	const flaky = flakyTests(reports);
	if (flaky.length > 0) {
		out.push("**Flaky tests** (failed, then passed on a retry):");
		let size = 0;
		let shown = 0;
		for (const { label, platforms: on } of flaky) {
			const line = `- \`${label}\` on ${on.join(", ")}`;
			size += Buffer.byteLength(line, "utf8") + 1;
			if (size > FLAKY_BYTES) break;
			out.push(line);
			shown++;
		}
		if (shown < flaky.length) out.push(`- and ${flaky.length - shown} more`);
	} else if (reports.length > 0) {
		out.push("No flaky tests.");
	}
	const missing = platforms.filter((platform) => !reports.some(([name]) => name === platform));
	if (missing.length > 0) {
		if (flaky.length > 0 || reports.length > 0) out.push("");
		out.push(`No CTRF report from ${missing.join(", ")}, so flaky tests there are not listed.`);
	}

	for (const platform of platforms) {
		const leg = legs[platform] ?? {};
		const section = [`## ${platform}`, ""];
		if (leg.attempt && String(leg.attempt) !== String(runAttempt)) {
			section.push(`_From attempt ${leg.attempt}: this leg did not run again in attempt ${runAttempt}._`, "");
		}
		if (summaries.has(platform)) {
			section.push(...summaryLines(summaries.get(platform), { budget: PLATFORM_BYTES - bytesOf(section) - 1, report: leg.report ?? `e2e-report-${platform}` }));
		} else {
			section.push(`No e2e summary for ${platform}.`);
		}
		out.push("", ...section);
	}
	return { body: `${out.join("\n")}\n`, results: true };
}

// Each platform's attempt: the one its Standalone job last ran on, at or
// before runAttempt. jobsFor(attempt) lists that attempt's jobs as
// [{ name, run_attempt }]. A platform with no job found keeps runAttempt.
function legAttempts(jobsFor, runAttempt, platforms = PLATFORMS) {
	const found = {};
	for (let attempt = runAttempt; attempt >= 1 && platforms.some((p) => !found[p]); attempt--) {
		let jobs;
		try {
			jobs = jobsFor(attempt);
		} catch {
			break;
		}
		for (const platform of platforms) {
			if (found[platform]) continue;
			const job = jobs.find((candidate) => candidate.name === `Standalone (${platform})`);
			const ran = Number(job?.run_attempt ?? attempt);
			if (job && Number.isInteger(ran) && ran >= 1 && ran <= runAttempt) found[platform] = ran;
		}
	}
	return Object.fromEntries(platforms.map((platform) => [platform, found[platform] ?? runAttempt]));
}

// The artifact to read for a platform at an attempt, from the run's artifact
// names, or null: that attempt's, or else the newest from an earlier attempt
// (when the jobs list could not be read, or the leg uploaded nothing). Returns
// { name, report, attempt }. A run on the ci.yml from before the per-platform
// legs uploaded one Linux summary, e2e-summary-<attempt>.
function pickArtifact(available, platform, attempt) {
	for (let n = attempt; n >= 1; n--) {
		const name = `e2e-summary-${n}-${platform}`;
		if (available.has(name)) return { name, report: `e2e-report-${n}-${platform}`, attempt: n };
		if (platform === "linux-x64" && available.has(`e2e-summary-${n}`)) return { name: `e2e-summary-${n}`, report: "e2e-report", attempt: n };
	}
	return null;
}

const jsonLines = (text) => text.split("\n").filter(Boolean).map((line) => JSON.parse(line));

function runGh(args) {
	return execFileSync("gh", args, { encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "inherit"] });
}

// The whole job. gh(args) runs `gh` and returns its stdout. Returns what it
// did, as one line for the log.
function post({ env, gh = runGh }) {
	const repo = env.GH_REPO;
	const pr = env.PR_NUMBER ?? "";
	if (!/^\d+$/.test(pr)) return "no pull request for this run";
	if (!/^\d+$/.test(env.RUN_ID ?? "") || !/^\d+$/.test(env.RUN_ATTEMPT ?? "")) throw new Error("RUN_ID and RUN_ATTEMPT must be numbers");
	const runAttempt = Number(env.RUN_ATTEMPT);
	const headSha = env.HEAD_SHA ?? "";
	// A run for an older commit must not overwrite the newer one's comment.
	const current = () => gh(["api", `repos/${repo}/pulls/${pr}`, "--jq", ".head.sha"]).trim();
	let head = current();
	if (head !== headSha) return `the pull request moved on to ${head}`;

	const attempts = legAttempts(
		(attempt) => jsonLines(gh(["api", "--paginate", `repos/${repo}/actions/runs/${env.RUN_ID}/attempts/${attempt}/jobs?per_page=100`, "--jq", ".jobs[] | [.name, .run_attempt] | @json"])).map(([name, ran]) => ({ name, run_attempt: ran })),
		runAttempt,
	);
	const available = new Map();
	for (const [name, size, expired] of jsonLines(gh(["api", "--paginate", `repos/${repo}/actions/runs/${env.RUN_ID}/artifacts?per_page=100`, "--jq", ".artifacts[] | [.name, .size_in_bytes, .expired] | @json"]))) {
		if (!expired && size <= ARTIFACT_BYTES) available.set(name, size);
	}
	const root = fs.mkdtempSync(path.join(env.RUNNER_TEMP, "e2e-summary-"));
	const legs = {};
	for (const platform of PLATFORMS) {
		const artifact = pickArtifact(available, platform, attempts[platform]);
		const attempt = artifact?.attempt ?? attempts[platform];
		legs[platform] = { attempt, report: artifact?.report ?? `e2e-report-${attempt}-${platform}`, summary: null, ctrf: null };
		if (!artifact) continue;
		const dir = path.join(root, platform);
		fs.mkdirSync(dir);
		try {
			gh(["run", "download", env.RUN_ID, "-n", artifact.name, "-D", dir]);
		} catch {
			continue;
		}
		legs[platform].summary = readCapped(path.join(dir, "summary.md"), SUMMARY_READ_BYTES);
		legs[platform].ctrf = readCapped(path.join(dir, "ctrf.json"), CTRF_BYTES);
	}

	const { body, results } = composeBody({ legs, headSha, runUrl: env.RUN_URL, runAttempt, conclusion: env.RUN_CONCLUSION });
	const file = path.join(root, "body.md");
	fs.writeFileSync(file, body);
	const ids = gh(["api", "--paginate", `repos/${repo}/issues/${pr}/comments?per_page=100`, "--jq", `.[] | select(.user.login == "${BOT}") | select(.body | startswith("${MARKER}")) | .id`]).split("\n").filter((id) => /^\d+$/.test(id));
	head = current();
	if (head !== headSha) return `the pull request moved on to ${head}`;
	if (ids.length > 0) {
		gh(["api", "-X", "PATCH", `repos/${repo}/issues/comments/${ids[0]}`, "-F", `body=@${file}`]);
		return `edited comment ${ids[0]}`;
	}
	if (!results) return "no e2e results and no comment to update";
	gh(["api", "-X", "POST", `repos/${repo}/issues/${pr}/comments`, "-F", `body=@${file}`]);
	return "posted a new comment";
}

function main(env = process.env, gh = runGh) {
	try {
		console.log(post({ env, gh }));
	} catch (error) {
		console.log("::warning::the e2e comment was not posted");
		console.log(String(error?.message ?? error).replace(/::/g, ": :"));
	}
}

module.exports = {
	PLATFORMS, MARKER, LIMIT, PLATFORM_BYTES, MAX_CLOSERS,
	readCapped, clean, defuse, fit, openFence, closers, summaryLines, testLabel, ctrfTests, flakyTests, composeBody, legAttempts, pickArtifact, post, main,
};

if (require.main === module) main();
