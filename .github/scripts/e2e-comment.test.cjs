// Dry runs of the "Post the comment" step of .github/workflows/e2e-comment.yml
// against a fake `gh`, and the rules that keep the workflow trusted.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const yaml = require("js-yaml");

const workflow = yaml.load(fs.readFileSync(path.join(__dirname, "..", "workflows", "e2e-comment.yml"), "utf8"));
const job = workflow.jobs.comment;
const script = job.steps.find((step) => step.name === "Post the comment").run;
const ci = yaml.load(fs.readFileSync(path.join(__dirname, "..", "workflows", "ci.yml"), "utf8"));
const standalone = ci.jobs.standalone;

const PLATFORMS = ["linux-x64", "mac-arm64", "windows-x64"];
const LIMIT = 65_536;

// A `gh` that logs each call and answers the three the script makes.
const FAKE_GH = `#!/usr/bin/env bash
echo "$*" >> "$FAKE_LOG"
[ -n "$FAKE_FAIL" ] && { echo "gh: HTTP 403: Resource not accessible by integration" >&2; exit 1; }
case "$*" in
  *"/pulls/"*) echo "$FAKE_HEAD" ;;
  *"--paginate"*) [ -n "$FAKE_COMMENT_ID" ] && echo "$FAKE_COMMENT_ID" || true ;;
  *"-F body=@"*) for a in "$@"; do case "$a" in body=@*) cp "\${a#body=@}" "$FAKE_BODY" ;; esac; done ;;
esac
`;

// legs: { "<platform>": { summary, ctrf, ctrfLink } }, each written where that leg's download lands.
function run({ legs = {}, head = "abc1234def5678", commentId = "", pr = "444", fail = "" }) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "e2e-comment-"));
	const bin = path.join(dir, "bin");
	const temp = path.join(dir, "temp");
	const summaryDir = path.join(temp, "e2e-summary");
	fs.mkdirSync(bin);
	fs.mkdirSync(summaryDir, { recursive: true });
	fs.writeFileSync(path.join(bin, "gh"), FAKE_GH, { mode: 0o755 });
	for (const [platform, leg] of Object.entries(legs)) {
		const folder = path.join(summaryDir, platform);
		fs.mkdirSync(folder);
		if (leg.summary !== undefined) fs.writeFileSync(path.join(folder, "summary.md"), leg.summary);
		if (leg.ctrf !== undefined) fs.writeFileSync(path.join(folder, "ctrf.json"), typeof leg.ctrf === "string" || Buffer.isBuffer(leg.ctrf) ? leg.ctrf : JSON.stringify(leg.ctrf));
		if (leg.ctrfLink !== undefined) fs.symlinkSync(leg.ctrfLink, path.join(folder, "ctrf.json"));
	}
	const log = path.join(dir, "log"), body = path.join(dir, "posted.md");
	fs.writeFileSync(log, "");
	const result = spawnSync("bash", ["-c", script], {
		env: {
			PATH: `${bin}:${process.env.PATH}`, RUNNER_TEMP: temp, SUMMARY_DIR: summaryDir,
			GH_REPO: "o/r", PR_NUMBER: pr, HEAD_SHA: "abc1234def5678", RUN_URL: "https://example.test/run/1", RUN_ATTEMPT: "2", RUN_CONCLUSION: "success",
			FAKE_LOG: log, FAKE_BODY: body, FAKE_HEAD: head, FAKE_COMMENT_ID: commentId, FAKE_FAIL: fail,
		},
		encoding: "utf8",
	});
	const calls = fs.readFileSync(log, "utf8").split("\n").filter(Boolean);
	const postedBytes = fs.existsSync(body) ? fs.readFileSync(body) : undefined;
	const posted = postedBytes?.toString("utf8");
	fs.rmSync(dir, { recursive: true });
	return { ...result, calls, posted, postedBytes };
}

const writes = (r) => r.calls.filter((call) => /^api -X /.test(call)).map((call) => call.split(" -F ")[0]);
const ctrf = (...tests) => ({ reportFormat: "CTRF", specVersion: "0.3.0", results: { tool: { name: "e2e" }, summary: { tests: tests.length }, tests } });
const flakyTest = (name) => ({ name, status: "passed", retries: 1, flaky: true });
const passedTest = (name) => ({ name, status: "passed" });
const flakySection = (posted) => posted.split("\n\n## ")[0].split("\n").slice(3).join("\n");
function section(posted, platform) {
	const start = posted.indexOf(`\n## ${platform}\n\n`);
	assert.notEqual(start, -1, `a ${platform} heading`);
	const rest = posted.slice(start + `\n## ${platform}\n\n`.length);
	const next = rest.indexOf("\n\n## ");
	return next < 0 ? rest.replace(/\n$/, "") : rest.slice(0, next);
}

const MARKER = "<!-- learnharness-e2e-summary -->";
const HEADER = "**e2e** for commit `abc1234`, [CI run](https://example.test/run/1) attempt 2, conclusion: success";
const PAIRING = "tests/e2e/pairing.e2e.ts > pairing > a code signs in [web]";

test("one new comment: marker, a header from GitHub metadata, the flaky tests, then each platform's summary", () => {
	const r = run({
		legs: {
			"linux-x64": { summary: "### e2e: 16 passed, 1 flaky\n", ctrf: ctrf(flakyTest(PAIRING), passedTest("tests/e2e/a.e2e.ts > a [web]")) },
			"windows-x64": { summary: "### e2e: 15 passed, 1 flaky\n", ctrf: ctrf(passedTest("tests/e2e/a.e2e.ts > a [web]"), flakyTest(PAIRING)) },
		},
	});
	assert.equal(r.status, 0, r.stderr);
	assert.deepEqual(writes(r), ["api -X POST repos/o/r/issues/444/comments"]);
	assert.equal(r.posted, [
		MARKER,
		HEADER,
		"",
		"**Flaky tests** (failed, then passed on a retry):",
		`- \`${PAIRING}\` on linux-x64, windows-x64`,
		"",
		"No CTRF report from mac-arm64, so flaky tests there are not listed.",
		"",
		"## linux-x64",
		"",
		"### e2e: 16 passed, 1 flaky",
		"",
		"## mac-arm64",
		"",
		"No e2e summary for mac-arm64.",
		"",
		"## windows-x64",
		"",
		"### e2e: 15 passed, 1 flaky",
		"",
	].join("\n"));
});

test("with every CTRF report read and none flaky, the comment says so", () => {
	const legs = Object.fromEntries(PLATFORMS.map((platform) => [platform, { summary: "### e2e: 3 passed\n", ctrf: ctrf(passedTest("t > x [web]")) }]));
	const r = run({ legs });
	assert.equal(r.status, 0, r.stderr);
	assert.equal(flakySection(r.posted), "No flaky tests.");
});

test("a flaky test name is cleaned, quoted as code with its backticks swapped, and listed once per test", () => {
	const name = "tests/e2e/x.e2e.ts > `odd` @someone\nnext\u0007 line [web]";
	const r = run({
		legs: {
			"linux-x64": { summary: "s\n", ctrf: ctrf(flakyTest(name), flakyTest(name)) },
			"mac-arm64": { summary: "s\n", ctrf: ctrf(flakyTest(name)) },
			"windows-x64": { summary: "s\n", ctrf: ctrf(flakyTest("t".repeat(300))) },
		},
	});
	assert.equal(r.status, 0, r.stderr);
	assert.equal(flakySection(r.posted), [
		"**Flaky tests** (failed, then passed on a retry):",
		"- `tests/e2e/x.e2e.ts > 'odd' @\u200bsomeone next line [web]` on linux-x64, mac-arm64",
		`- \`${"t".repeat(200)}...\` on windows-x64`,
	].join("\n"));
});

test("a malformed, oversized, linked or oddly shaped CTRF report is skipped, never fatal", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "e2e-comment-target-"));
	const target = path.join(dir, "ctrf.json");
	fs.writeFileSync(target, JSON.stringify(ctrf(flakyTest("linked"))));
	for (const bad of ["{not json", "[".repeat(100_000), JSON.stringify({ results: [] }), JSON.stringify({ results: { tests: {} } }), "null", Buffer.alloc((16 << 20) + 1, 0x20)]) {
		const r = run({ legs: { "linux-x64": { summary: "s\n", ctrf: bad }, "mac-arm64": { summary: "s\n", ctrfLink: target } } });
		assert.equal(r.status, 0, r.stderr);
		assert.deepEqual(writes(r), ["api -X POST repos/o/r/issues/444/comments"]);
		assert.equal(flakySection(r.posted), "No CTRF report from linux-x64, mac-arm64, windows-x64, so flaky tests there are not listed.");
	}
	fs.rmSync(dir, { recursive: true });
	const shapes = run({ legs: { "linux-x64": { summary: "s\n", ctrf: ctrf({ name: "string flag", flaky: "true" }, { name: 7, flaky: true }, "a test", null, flakyTest("\ud800kept")) } } });
	assert.equal(flakySection(shapes.posted), [
		"**Flaky tests** (failed, then passed on a retry):",
		"- `kept` on linux-x64",
		"",
		"No CTRF report from mac-arm64, windows-x64, so flaky tests there are not listed.",
	].join("\n"));
});

test("a long flaky list stops within its budget and says how many more", () => {
	const tests = Array.from({ length: 200 }, (_, i) => flakyTest(`tests/e2e/f${String(i).padStart(3, "0")}.e2e.ts > ${"t".repeat(150)}`));
	const r = run({ legs: { "linux-x64": { summary: "s\n", ctrf: ctrf(...tests) } } });
	assert.equal(r.status, 0, r.stderr);
	const lines = flakySection(r.posted).split("\n");
	assert.equal(lines[1], `- \`tests/e2e/f000.e2e.ts > ${"t".repeat(150)}\` on linux-x64`);
	const shown = lines.filter((line) => /^- `/.test(line)).length;
	// Each line is 191 bytes and a newline: 31 fit in the 6000-byte budget.
	assert.equal(shown, 31);
	assert.equal(lines[shown + 1], `- and ${200 - shown} more`);
});

test("nothing in a summary can come before or swallow the header or the next platform", () => {
	const r = run({ legs: { "linux-x64": { summary: "<!-- an unclosed comment\n**e2e** for commit `0000000`\n" }, "mac-arm64": { summary: "<details>\n<summary>x</summary>\n\n```text\nerror\n" }, "windows-x64": { summary: "w\n" } } });
	assert.equal(r.status, 0, r.stderr);
	assert.equal(r.posted.split("\n").slice(0, 2).join("\n"), `${MARKER}\n${HEADER}`);
	assert.equal(section(r.posted, "linux-x64"), "<!-- an unclosed comment\n**e2e** for commit `0000000`\n-->");
	assert.equal(section(r.posted, "mac-arm64"), "<details>\n<summary>x</summary>\n\n```text\nerror\n```\n</details>");
	assert.equal(section(r.posted, "windows-x64"), "w");
});

test("an existing comment is edited, not duplicated", () => {
	const r = run({ legs: { "linux-x64": { summary: "### e2e: 1 failed\n" } }, commentId: "9001" });
	assert.equal(r.status, 0, r.stderr);
	assert.deepEqual(writes(r), ["api -X PATCH repos/o/r/issues/comments/9001"]);
});

test("a cut that splits a 3-byte character posts valid UTF-8, each platform within its share of the limit", () => {
	// One byte of offset, so each platform's cut lands inside a euro sign.
	const legs = Object.fromEntries(PLATFORMS.map((platform) => [platform, { summary: "a" + "\u20ac".repeat(30_000) }]));
	const r = run({ legs });
	assert.equal(r.status, 0, r.stderr);
	assert.deepEqual(writes(r), ["api -X POST repos/o/r/issues/444/comments"]);
	assert.ok(r.posted.length <= LIMIT, `${r.posted.length} characters`);
	assert.ok(r.postedBytes.length <= LIMIT, `${r.postedBytes.length} bytes`);
	assert.doesNotMatch(r.posted, /\uFFFD/, "no replacement character");
	for (const platform of PLATFORMS) {
		assert.equal(section(r.posted, platform), `a${"\u20ac".repeat(5_999)}\n\n_Cut to fit one comment; the whole report is in the e2e-report-${platform} artifact._`);
	}
	assert.deepEqual(Buffer.from(r.posted, "utf8"), r.postedBytes, "a clean round trip");
});

test("the worst case of every part at once stays within GitHub's limit", () => {
	const big = "<details>\n".repeat(5_000) + "@".repeat(100_000);
	const tests = Array.from({ length: 500 }, (_, i) => flakyTest(`${i} ${"@".repeat(300)}`));
	const legs = Object.fromEntries(PLATFORMS.map((platform) => [platform, { summary: big, ctrf: ctrf(...tests) }]));
	const r = run({ legs });
	assert.equal(r.status, 0, r.stderr);
	assert.ok(r.postedBytes.length <= LIMIT, `${r.postedBytes.length} bytes`);
	assert.doesNotMatch(r.posted, /@(?!\u200b)/);
	assert.equal(section(r.posted, "windows-x64").split("</details>").length - 1, 20);
});

test("every @ is defused, also when the summary is mostly @ and gets cut", () => {
	const r = run({ legs: { "linux-x64": { summary: "@a @b\n".repeat(20_000) + "tail @z" } } });
	assert.equal(r.status, 0, r.stderr);
	assert.match(r.posted, /@\u200ba/);
	assert.doesNotMatch(r.posted, /@(?!\u200b)/, "no @ without a zero-width space after it");
	assert.ok(r.postedBytes.length <= LIMIT);
});

test("invalid UTF-8 and control characters are dropped, tabs and newlines stay", () => {
	const r = run({ legs: { "mac-arm64": { summary: Buffer.concat([Buffer.from("ok\tline\nx"), Buffer.from([0xff, 0xfe, 0x00, 0x1b]), Buffer.from("y\n")]) } } });
	assert.equal(r.status, 0, r.stderr);
	assert.equal(section(r.posted, "mac-arm64"), "ok\tline\nxy");
});

test("with no summary, a stale comment is replaced by a note and nothing new is posted", () => {
	const stale = run({ commentId: "9001", legs: { "linux-x64": { ctrf: ctrf(flakyTest("x")) } } });
	assert.equal(stale.status, 0, stale.stderr);
	assert.deepEqual(writes(stale), ["api -X PATCH repos/o/r/issues/comments/9001"]);
	assert.equal(stale.posted, `${MARKER}\n${HEADER}\n\nNo e2e summary was written for this run.\n`);
	const none = run({});
	assert.equal(none.status, 0, none.stderr);
	assert.deepEqual(writes(none), []);
});

test("a run for an older commit, or without a pull request, posts nothing", () => {
	const old = run({ legs: { "linux-x64": { summary: "x" } }, head: "def456" });
	assert.equal(old.status, 0, old.stderr);
	assert.deepEqual(writes(old), []);
	const fork = run({ legs: { "linux-x64": { summary: "x" } }, pr: "" });
	assert.equal(fork.status, 0, fork.stderr);
	assert.deepEqual(fork.calls, []);
});

test("a read-only token or an API error never fails the step", () => {
	const r = run({ legs: { "linux-x64": { summary: "### e2e\n" } }, fail: "1" });
	assert.equal(r.status, 0, r.stderr);
	assert.match(r.stdout, /::warning::the e2e comment was not posted/);
});

test("the workflow checks out nothing, skips what it should, never fails, and is the only write token holder", () => {
	assert.deepEqual(workflow.on, { workflow_run: { workflows: ["CI"], types: ["completed"] } });
	assert.deepEqual(workflow.permissions, {});
	assert.deepEqual(job.permissions, { actions: "read", "pull-requests": "write" });
	assert.deepEqual(job.steps.filter((step) => /^actions\/checkout/.test(step.uses ?? "")), []);
	assert.match(job.if, /workflow_run\.path == '\.github\/workflows\/ci\.yml'/);
	assert.match(job.if, /workflow_run\.conclusion != 'cancelled'/);
	assert.match(job.if, /triggering_actor\.login != 'dependabot\[bot\]'/);
	const post = job.steps.find((step) => step.name === "Post the comment");
	assert.equal(post["continue-on-error"], true);
	assert.match(post.run, /exit 0\s*$/);
	assert.match(post.run, /python3 -I - /, "Python runs isolated from the environment and the current folder");
	assert.equal(ci.permissions["pull-requests"], undefined, "CI itself never holds a write token");
	for (const [id, other] of Object.entries(ci.jobs)) assert.equal(other.permissions?.["pull-requests"], undefined, `ci.yml ${id}`);
});

test("CI runs e2e on all three platforms, with one retry, no agent tests, and screenshot tests on Linux only", () => {
	const legs = standalone.strategy.matrix.include;
	assert.deepEqual(legs.map((leg) => leg.platform).sort(), PLATFORMS);
	assert.deepEqual(Object.fromEntries(legs.map((leg) => [leg.platform, leg.e2e_exclude])), { "linux-x64": "agent", "mac-arm64": "agent,visual", "windows-x64": "agent,visual" });
	assert.deepEqual(Object.fromEntries(legs.map((leg) => [leg.platform, leg.browsers])), {
		"linux-x64": "~/.cache/ms-playwright", "mac-arm64": "~/Library/Caches/ms-playwright", "windows-x64": "~\\AppData\\Local\\ms-playwright",
	});
	const step = (name) => standalone.steps.find((candidate) => candidate.name === name);
	for (const name of ["Restore the e2e browser", "Install the e2e browser", "e2e"]) assert.equal(step(name).if, undefined, `${name} runs on every leg`);
	assert.equal(step("Restore the e2e browser").with.path, "${{ matrix.browsers }}");
	assert.equal(step("Restore the e2e browser").with.key, "e2e-browsers-v1-${{ matrix.os }}-${{ runner.arch }}-${{ hashFiles('package-lock.json') }}");
	assert.equal(step("Install the e2e browser").run, 'if [ "$RUNNER_OS" = Linux ]; then\n  npx e2e-web install chromium --with-deps\nelse\n  npx e2e-web install chromium\nfi\n');
	const e2e = step("e2e");
	assert.equal(e2e.run, 'npx e2e run --exclude-tag "$EXCLUDE_TAGS" --retries 1 --max-failures 3 --reporter list,junit,markdown,ctrf');
	assert.deepEqual(e2e.env, { LH_E2E_SERVER: "standalone", E2E_TELEMETRY_DISABLED: "1", EXCLUDE_TAGS: "${{ matrix.e2e_exclude }}" }, "no token reaches PR code");
});

test("each leg uploads its own report and summary, and the commenter downloads exactly those summaries", () => {
	const uploads = standalone.steps.filter((step) => step.uses === "actions/upload-artifact@v7" && /^e2e-/.test(String(step.with.name)));
	assert.deepEqual(uploads.map((step) => step.with.name), ["e2e-report-${{ matrix.platform }}", "e2e-summary-${{ github.run_attempt }}-${{ matrix.platform }}"]);
	for (const step of uploads) {
		assert.equal(step.if, "${{ !cancelled() }}", `${step.name} runs on every leg`);
		assert.equal(step.with["include-hidden-files"], true, `${step.name}: .e2e/ is hidden`);
	}
	const [report, summary] = uploads;
	assert.equal(report.with.path, ".e2e/report.json\n.e2e/junit.xml\n.e2e/ctrf.json\n.e2e/results\n", "never the app log, which holds a pairing link");
	assert.equal(summary.with.path, ".e2e/summary.md\n.e2e/ctrf.json\n");
	assert.equal(summary["continue-on-error"], true);
	const downloads = job.steps.filter((step) => step.uses === "actions/download-artifact@v8");
	assert.deepEqual(downloads.map((step) => [step.with.name, step.with.path]), PLATFORMS.map((platform) => [
		`e2e-summary-\${{ github.event.workflow_run.run_attempt }}-${platform}`, `\${{ runner.temp }}/e2e-summary/${platform}`,
	]), "the same attempt and platforms the legs upload, each into its own folder");
	for (const step of downloads) {
		assert.equal(step["continue-on-error"], true);
		assert.equal(step.with["run-id"], "${{ github.event.workflow_run.id }}");
		assert.equal(step.with.pattern, undefined, "by exact name only");
	}
	assert.match(script, new RegExp(`platforms=\\(${PLATFORMS.join(" ")}\\)`));
});
