// Tests for .github/scripts/e2e-comment.cjs against a fake `gh`, and the rules
// that keep .github/workflows/e2e-comment.yml trusted.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const yaml = require("js-yaml");
const { PLATFORMS, MARKER, LIMIT, MAX_CLOSERS, readCapped, fit, openFence, closers, legAttempts, pickArtifact, post } = require("./e2e-comment.cjs");

const workflow = yaml.load(fs.readFileSync(path.join(__dirname, "..", "workflows", "e2e-comment.yml"), "utf8"));
const job = workflow.jobs.comment;
const ci = yaml.load(fs.readFileSync(path.join(__dirname, "..", "workflows", "ci.yml"), "utf8"));
const standalone = ci.jobs.standalone;

const HEAD = "abc1234def5678";
const HEADER = "**e2e** for commit `abc1234`, [CI run](https://example.test/run/1) attempt 2, conclusion: success";

// legs: { "<platform>": { summary, ctrf, ctrfLink, attempt } }, each uploaded
// as e2e-summary-<attempt>-<platform> (attempt 2 unless given). jobs: the
// Standalone jobs' run_attempt per platform for attempt 2. artifacts: extra
// artifact names. jobsFail: every jobs list fails. Runs post() and returns the
// gh calls and the posted body.
function run({ legs = {}, head = HEAD, commentId = "", pr = "444", fail = false, jobs, jobsFail = false, artifacts = [], oldLinux } = {}) {
	const temp = fs.mkdtempSync(path.join(os.tmpdir(), "e2e-comment-"));
	const uploads = new Map();
	for (const [platform, leg] of Object.entries(legs)) uploads.set(`e2e-summary-${leg.attempt ?? 2}-${platform}`, leg);
	if (oldLinux) uploads.set("e2e-summary-2", oldLinux);
	for (const name of artifacts) uploads.set(name, {});
	const calls = [];
	let posted;
	const gh = (args) => {
		calls.push(args.join(" "));
		if (fail) throw new Error("gh: HTTP 403: Resource not accessible by integration");
		const [first, second, third] = args;
		if (first === "api" && /\/pulls\/\d+$/.test(second)) return `${head}\n`;
		if (first === "api" && second === "--paginate" && /\/attempts\/\d+\/jobs/.test(third)) {
			if (jobsFail) throw new Error("gh: HTTP 502");
			const attempt = Number(/attempts\/(\d+)/.exec(third)[1]);
			const ran = jobs ?? {};
			return PLATFORMS.map((platform) => JSON.stringify([`Standalone (${platform})`, attempt === 2 ? (ran[platform] ?? 2) : attempt])).join("\n");
		}
		if (first === "api" && second === "--paginate" && /\/artifacts/.test(third)) return [...uploads.keys()].map((name) => JSON.stringify([name, 100, false])).join("\n");
		if (first === "api" && second === "--paginate" && /\/comments/.test(third)) return commentId ? `${commentId}\n` : "";
		if (first === "run" && second === "download") {
			const leg = uploads.get(args[4]);
			const dir = args[6];
			if (!leg) throw new Error("no artifact");
			if (leg.summary !== undefined) fs.writeFileSync(path.join(dir, "summary.md"), leg.summary);
			if (leg.ctrf !== undefined) fs.writeFileSync(path.join(dir, "ctrf.json"), typeof leg.ctrf === "string" || Buffer.isBuffer(leg.ctrf) ? leg.ctrf : JSON.stringify(leg.ctrf));
			if (leg.ctrfLink !== undefined) fs.symlinkSync(leg.ctrfLink, path.join(dir, "ctrf.json"));
			return "";
		}
		if (first === "api" && second === "-X") {
			const field = args.find((arg) => arg.startsWith("body=@"));
			posted = fs.readFileSync(field.slice("body=@".length));
			return "{}";
		}
		throw new Error(`unexpected gh ${args.join(" ")}`);
	};
	const env = { GH_REPO: "o/r", PR_NUMBER: pr, HEAD_SHA: HEAD, RUN_ID: "77", RUN_URL: "https://example.test/run/1", RUN_ATTEMPT: "2", RUN_CONCLUSION: "success", RUNNER_TEMP: temp };
	let result, error;
	try {
		result = post({ env, gh });
	} catch (caught) {
		error = caught;
	}
	fs.rmSync(temp, { recursive: true });
	return { result, error, calls, posted: posted?.toString("utf8"), postedBytes: posted };
}

const writes = (r) => r.calls.filter((call) => /^api -X /.test(call)).map((call) => call.split(" -F ")[0]);
const downloads = (r) => r.calls.filter((call) => /^run download /.test(call)).map((call) => call.split(" ")[4]);
const ctrf = (...tests) => ({ reportFormat: "CTRF", specVersion: "0.3.0", results: { tool: { name: "e2e" }, summary: { tests: tests.length }, tests } });
const flakyTest = (name, testId) => ({ name, ...(testId ? { testId } : {}), status: "passed", retries: 1, flaky: true });
const passedTest = (name) => ({ name, status: "passed" });
const flakySection = (posted) => posted.split("\n\n## ")[0].split("\n").slice(3).join("\n");
function section(posted, platform) {
	const start = posted.indexOf(`\n## ${platform}\n\n`);
	assert.notEqual(start, -1, `a ${platform} heading`);
	const rest = posted.slice(start + `\n## ${platform}\n\n`.length);
	const next = rest.indexOf("\n\n## ");
	return next < 0 ? rest.replace(/\n$/, "") : rest.slice(0, next);
}

const PAIRING = "tests/e2e/pairing.e2e.ts > pairing > a code signs in [web]";

test("one new comment: marker, a header from GitHub metadata, the flaky tests, then each platform's summary", () => {
	const r = run({
		legs: {
			"linux-x64": { summary: "### e2e: 16 passed, 1 flaky\n", ctrf: ctrf(flakyTest(PAIRING, "t1"), passedTest("tests/e2e/a.e2e.ts > a [web]")) },
			"windows-x64": { summary: "### e2e: 15 passed, 1 flaky\n", ctrf: ctrf(passedTest("tests/e2e/a.e2e.ts > a [web]"), flakyTest(PAIRING, "t1")) },
		},
	});
	assert.equal(r.error, undefined);
	assert.deepEqual(writes(r), ["api -X POST repos/o/r/issues/444/comments"]);
	assert.deepEqual(downloads(r), ["e2e-summary-2-linux-x64", "e2e-summary-2-windows-x64"], "by exact name, only those that exist");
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

test("after a re-run of failed jobs, each platform's data comes from the attempt its leg last ran on", () => {
	const r = run({
		jobs: { "linux-x64": 1, "windows-x64": 1 },
		legs: {
			"linux-x64": { attempt: 1, summary: "linux from 1\n" },
			"mac-arm64": { summary: "mac from 2\n" },
			"windows-x64": { attempt: 1, summary: "windows from 1\n" },
		},
		artifacts: ["e2e-summary-1-mac-arm64"],
	});
	assert.deepEqual(downloads(r), ["e2e-summary-1-linux-x64", "e2e-summary-2-mac-arm64", "e2e-summary-1-windows-x64"]);
	assert.equal(section(r.posted, "linux-x64"), "_From attempt 1: this leg did not run again in attempt 2._\n\nlinux from 1");
	assert.equal(section(r.posted, "mac-arm64"), "mac from 2");
});

test("legAttempts looks back through earlier attempts for a leg the latest attempt does not list", () => {
	const lists = { 3: [{ name: "Standalone (mac-arm64)", run_attempt: 3 }], 2: [{ name: "Standalone (linux-x64)", run_attempt: 1 }], 1: [{ name: "Standalone (windows-x64)", run_attempt: 1 }] };
	assert.deepEqual(legAttempts((attempt) => lists[attempt] ?? [], 3), { "linux-x64": 1, "mac-arm64": 3, "windows-x64": 1 });
	assert.deepEqual(legAttempts(() => { throw new Error("403"); }, 2), { "linux-x64": 2, "mac-arm64": 2, "windows-x64": 2 }, "an unreadable list keeps the run's attempt");
	assert.deepEqual(legAttempts(() => [{ name: "Standalone (linux-x64)", run_attempt: 9 }], 2)["linux-x64"], 2, "never an attempt after the run's");
});

test("when the jobs list fails or the chosen attempt has no artifact, a leg falls back to its newest earlier summary", () => {
	const r = run({
		jobsFail: true,
		legs: {
			"linux-x64": { attempt: 1, summary: "linux from 1\n" },
			"mac-arm64": { summary: "mac from 2\n" },
		},
		artifacts: ["e2e-summary-1-mac-arm64"],
	});
	assert.equal(r.error, undefined);
	assert.deepEqual(downloads(r), ["e2e-summary-1-linux-x64", "e2e-summary-2-mac-arm64"]);
	assert.equal(section(r.posted, "linux-x64"), "_From attempt 1: this leg did not run again in attempt 2._\n\nlinux from 1");
	assert.equal(section(r.posted, "mac-arm64"), "mac from 2");
	assert.equal(section(r.posted, "windows-x64"), "No e2e summary for windows-x64.");
	const available = new Set(["e2e-summary-1-windows-x64", "e2e-summary-2-windows-x64", "e2e-summary-4-windows-x64"]);
	assert.deepEqual(pickArtifact(available, "windows-x64", 3), { name: "e2e-summary-2-windows-x64", report: "e2e-report-2-windows-x64", attempt: 2 }, "the newest below the chosen attempt, never a later one");
	assert.equal(pickArtifact(available, "mac-arm64", 3), null);
});

test("a run on the ci.yml from before the per-platform legs falls back to its one Linux summary", () => {
	const r = run({ oldLinux: { summary: "### old e2e\n" } });
	assert.deepEqual(downloads(r), ["e2e-summary-2"]);
	assert.equal(section(r.posted, "linux-x64"), "### old e2e");
	assert.deepEqual(pickArtifact(new Set(["e2e-summary-2", "e2e-summary-2-linux-x64"]), "linux-x64", 2), { name: "e2e-summary-2-linux-x64", report: "e2e-report-2-linux-x64", attempt: 2 });
	assert.equal(pickArtifact(new Set(["e2e-summary-2"]), "mac-arm64", 2), null);
});

test("with every CTRF report read and none flaky, the comment says so", () => {
	const legs = Object.fromEntries(PLATFORMS.map((platform) => [platform, { summary: "### e2e: 3 passed\n", ctrf: ctrf(passedTest("t > x [web]")) }]));
	const r = run({ legs });
	assert.equal(flakySection(r.posted), "No flaky tests.");
});

test("a CTRF report alone, with no summary, is enough to post its flaky list", () => {
	const r = run({ legs: { "mac-arm64": { ctrf: ctrf(flakyTest("x > y [web]")) } } });
	assert.deepEqual(writes(r), ["api -X POST repos/o/r/issues/444/comments"]);
	assert.match(r.posted, /- `x > y \[web\]` on mac-arm64/);
	assert.equal(section(r.posted, "mac-arm64"), "No e2e summary for mac-arm64.");
});

test("flaky tests are keyed by testId: one label per test, the clip only on the label", () => {
	const name = "tests/e2e/x.e2e.ts > `odd` @someone\nnext\u0007 line [web]";
	const long = "t".repeat(300);
	const r = run({
		legs: {
			"linux-x64": { summary: "s\n", ctrf: ctrf(flakyTest(name, "a"), flakyTest(name, "a"), flakyTest(`${long}1`, "b")) },
			"mac-arm64": { summary: "s\n", ctrf: ctrf(flakyTest(name, "a")) },
			"windows-x64": { summary: "s\n", ctrf: ctrf(flakyTest(`${long}2`, "c")) },
		},
	});
	assert.equal(flakySection(r.posted), [
		"**Flaky tests** (failed, then passed on a retry):",
		"- `tests/e2e/x.e2e.ts > 'odd' @​someone next line [web]` on linux-x64, mac-arm64",
		`- \`${"t".repeat(200)}...\` on linux-x64`,
		`- \`${"t".repeat(200)}...\` on windows-x64`,
	].join("\n"), "two tests whose names share their first 200 characters stay two");
});

test("a malformed, oversized, linked or oddly shaped CTRF report is skipped, never fatal", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "e2e-comment-target-"));
	const target = path.join(dir, "ctrf.json");
	fs.writeFileSync(target, JSON.stringify(ctrf(flakyTest("linked"))));
	for (const bad of ["{not json", "[".repeat(100_000), JSON.stringify({ results: [] }), JSON.stringify({ results: { tests: {} } }), "null", Buffer.alloc((16 << 20) + 1, 0x20)]) {
		const r = run({ legs: { "linux-x64": { summary: "s\n", ctrf: bad }, "mac-arm64": { summary: "s\n", ctrfLink: target } } });
		assert.equal(r.error, undefined);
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

test("readCapped reads only a regular file, through no link, up to its cap", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "e2e-comment-read-"));
	fs.writeFileSync(path.join(dir, "f"), "0123456789");
	fs.symlinkSync(path.join(dir, "f"), path.join(dir, "link"));
	fs.mkdirSync(path.join(dir, "folder"));
	assert.equal(readCapped(path.join(dir, "f"), 4).toString(), "01234", "the cap and one byte to tell it was over");
	assert.equal(readCapped(path.join(dir, "link"), 100), null);
	assert.equal(readCapped(path.join(dir, "folder"), 100), null);
	assert.equal(readCapped(path.join(dir, "missing"), 100), null);
	fs.rmSync(dir, { recursive: true });
});

test("a long flaky list stops within its budget and says how many more", () => {
	const tests = Array.from({ length: 200 }, (_, i) => flakyTest(`tests/e2e/f${String(i).padStart(3, "0")}.e2e.ts > ${"t".repeat(150)}`));
	const r = run({ legs: { "linux-x64": { summary: "s\n", ctrf: ctrf(...tests) } } });
	const lines = flakySection(r.posted).split("\n");
	assert.equal(lines[1], `- \`tests/e2e/f000.e2e.ts > ${"t".repeat(150)}\` on linux-x64`);
	const shown = lines.filter((line) => /^- `/.test(line)).length;
	// Each line is 191 bytes and a newline: 31 fit in the 6000-byte budget.
	assert.equal(shown, 31);
	assert.equal(lines[shown + 1], `- and ${200 - shown} more`);
});

test("nothing in a summary can come before or swallow the header or the next platform", () => {
	const r = run({ legs: { "linux-x64": { summary: "<!-- an unclosed comment\n**e2e** for commit `0000000`\n" }, "mac-arm64": { summary: "<details>\n<summary>x</summary>\n\n````text\nerror\n```\nstill code\n" }, "windows-x64": { summary: "~~~~~\nw\n" } } });
	assert.equal(r.posted.split("\n").slice(0, 2).join("\n"), `${MARKER}\n${HEADER}`);
	assert.equal(section(r.posted, "linux-x64"), "<!-- an unclosed comment\n**e2e** for commit `0000000`\n-->");
	assert.equal(section(r.posted, "mac-arm64"), "<details>\n<summary>x</summary>\n\n````text\nerror\n```\nstill code\n````\n</details>", "the fence closes with its own length");
	assert.equal(section(r.posted, "windows-x64"), "~~~~~\nw\n~~~~~", "and its own character");
});

test("openFence and closers follow CommonMark's fence rules", () => {
	assert.equal(openFence("```js\nx\n```\n"), "");
	assert.equal(openFence("```js\nx\n~~~\n"), "```");
	assert.equal(openFence("``` a`b\n"), "", "a backtick in the info string is not a fence");
	assert.equal(openFence("~~~~\n~~~ not a closer\n"), "~~~~");
	assert.deepEqual(closers("<details><details></details>"), ["</details>"]);
});

test("over the cap of open folds, a summary's fold tags are escaped instead, so later platforms stay unfolded", () => {
	const big = "<details>\n".repeat(MAX_CLOSERS + 1) + "body\n";
	const r = run({ legs: { "linux-x64": { summary: big }, "mac-arm64": { summary: "m\n" } } });
	const linux = section(r.posted, "linux-x64");
	assert.doesNotMatch(linux, /<\/?details/i);
	assert.equal(linux.split("&lt;details>").length - 1, MAX_CLOSERS + 1);
	assert.equal(section(r.posted, "mac-arm64"), "m");
	const atCap = run({ legs: { "linux-x64": { summary: "<details>\n".repeat(MAX_CLOSERS) } } });
	assert.equal(section(atCap.posted, "linux-x64").split("</details>").length - 1, MAX_CLOSERS);
});

test("an existing comment is edited, not duplicated", () => {
	const r = run({ legs: { "linux-x64": { summary: "### e2e: 1 failed\n" } }, commentId: "9001" });
	assert.deepEqual(writes(r), ["api -X PATCH repos/o/r/issues/comments/9001"]);
});

test("a cut that splits a 3-byte character posts valid UTF-8, each platform within its share of the limit", () => {
	const legs = Object.fromEntries(PLATFORMS.map((platform) => [platform, { summary: "a" + "€".repeat(30_000) }]));
	const r = run({ legs });
	assert.ok(r.postedBytes.length <= LIMIT, `${r.postedBytes.length} bytes`);
	assert.doesNotMatch(r.posted, /�/, "no replacement character");
	for (const platform of PLATFORMS) {
		assert.match(section(r.posted, platform), new RegExp(`^a€{5000,}\n\n_Cut to fit one comment; the whole report is in the e2e-report-2-${platform} artifact\\._$`));
	}
	assert.deepEqual(Buffer.from(r.posted, "utf8"), r.postedBytes, "a clean round trip");
	assert.deepEqual(fit("a€€", 5), ["a€", true]);
});

test("the worst case of every part at once stays within GitHub's limit", () => {
	const big = "<details>\n".repeat(5_000) + "@".repeat(100_000);
	const tests = Array.from({ length: 500 }, (_, i) => flakyTest(`${i} ${"@".repeat(300)}`));
	const legs = Object.fromEntries(PLATFORMS.map((platform) => [platform, { summary: big, ctrf: ctrf(...tests), attempt: 1 }]));
	const r = run({ legs, jobs: { "linux-x64": 1, "mac-arm64": 1, "windows-x64": 1 } });
	assert.ok(r.postedBytes.length <= LIMIT, `${r.postedBytes.length} bytes`);
	assert.doesNotMatch(r.posted, /@(?!​)/);
	const fence = run({ legs: Object.fromEntries(PLATFORMS.map((platform) => [platform, { summary: `${"`".repeat(30_000)}\n${"x".repeat(30_000)}` }])) });
	assert.ok(fence.postedBytes.length <= LIMIT, `a long open fence: ${fence.postedBytes.length} bytes`);
});

test("every @ is defused, also when the summary is mostly @ and gets cut", () => {
	const r = run({ legs: { "linux-x64": { summary: "@a @b\n".repeat(20_000) + "tail @z" } } });
	assert.match(r.posted, /@​a/);
	assert.doesNotMatch(r.posted, /@(?!​)/, "no @ without a zero-width space after it");
	assert.ok(r.postedBytes.length <= LIMIT);
});

test("invalid UTF-8 and control characters are dropped, tabs and newlines stay", () => {
	const r = run({ legs: { "mac-arm64": { summary: Buffer.concat([Buffer.from("ok\tline\nx"), Buffer.from([0xff, 0xfe, 0x00, 0x1b, 0xc2, 0x85]), Buffer.from("y\n")]) } } });
	assert.equal(section(r.posted, "mac-arm64"), "ok\tline\nxy");
});

test("with no results, a stale comment is replaced by a note and nothing new is posted", () => {
	const stale = run({ commentId: "9001", legs: { "linux-x64": { summary: "  \n", ctrf: "{bad" } } });
	assert.deepEqual(writes(stale), ["api -X PATCH repos/o/r/issues/comments/9001"]);
	assert.equal(stale.posted, `${MARKER}\n${HEADER}\n\nNo e2e summary was written for this run.\n`);
	const none = run({});
	assert.deepEqual(writes(none), []);
});

test("a run for an older commit, or without a pull request, posts nothing", () => {
	const old = run({ legs: { "linux-x64": { summary: "x" } }, head: "def456" });
	assert.deepEqual(writes(old), []);
	assert.deepEqual(downloads(old), []);
	for (const pr of ["", "12a", "1 2", "../1"]) {
		const fork = run({ legs: { "linux-x64": { summary: "x" } }, pr });
		assert.deepEqual(fork.calls, [], `PR number ${JSON.stringify(pr)}`);
	}
});

test("an API error is thrown to main, which only warns", () => {
	const r = run({ legs: { "linux-x64": { summary: "### e2e\n" } }, fail: true });
	assert.match(r.error.message, /403/);
	const { main } = require("./e2e-comment.cjs");
	const logged = [];
	const log = console.log;
	console.log = (line) => logged.push(line);
	try {
		main({ GH_REPO: "o/r", PR_NUMBER: "1", RUN_ID: "1", RUN_ATTEMPT: "1", HEAD_SHA: HEAD }, () => { throw new Error("::error::boom"); });
	} finally {
		console.log = log;
	}
	assert.deepEqual(logged, ["::warning::the e2e comment was not posted", ": :error: :boom"]);
});

test("the workflow checks out only the default branch's scripts, skips what it should, never fails, and is the only write token holder", () => {
	assert.deepEqual(workflow.on, { workflow_run: { workflows: ["CI"], types: ["completed"] } });
	assert.deepEqual(workflow.permissions, {});
	assert.deepEqual(job.permissions, { contents: "read", actions: "read", "pull-requests": "write" });
	assert.match(job.if, /workflow_run\.path == '\.github\/workflows\/ci\.yml'/);
	assert.match(job.if, /workflow_run\.conclusion != 'cancelled'/);
	assert.match(job.if, /triggering_actor\.login != 'dependabot\[bot\]'/);
	assert.match(job.if, /pull_requests\[0\]\.number != ''/);
	const uses = job.steps.filter((step) => step.uses).map((step) => step.uses);
	assert.deepEqual(uses, ["actions/checkout@v7"], "no download action: the script downloads by exact name");
	assert.deepEqual(job.steps[0].with, { ref: "${{ github.event.repository.default_branch }}", "persist-credentials": false, "sparse-checkout": ".github/scripts" });
	const postStep = job.steps.find((step) => step.name === "Post the comment");
	assert.equal(postStep["continue-on-error"], true);
	assert.equal(postStep.run, 'if [ ! -f .github/scripts/e2e-comment.cjs ]; then\n  echo "::warning::the e2e comment was not posted"\n  exit 0\nfi\nnode .github/scripts/e2e-comment.cjs\n', "a failed checkout warns instead of crashing");
	assert.equal(postStep.env.RUN_ATTEMPT, "${{ github.event.workflow_run.run_attempt }}");
	assert.equal(postStep.env.RUN_ID, "${{ github.event.workflow_run.id }}");
	assert.equal(ci.permissions["pull-requests"], undefined, "CI itself never holds a write token");
	for (const [id, other] of Object.entries(ci.jobs)) assert.equal(other.permissions?.["pull-requests"], undefined, `ci.yml ${id}`);
});

test("CI runs e2e on all three platforms, with one retry, no agent tests, and screenshot tests on Linux only", () => {
	const legs = standalone.strategy.matrix.include;
	assert.deepEqual(legs.map((leg) => leg.platform).sort(), [...PLATFORMS].sort());
	assert.equal(standalone.name, "Standalone (${{ matrix.platform }})", "the job name the script looks up");
	assert.deepEqual(Object.fromEntries(legs.map((leg) => [leg.platform, leg.e2e_exclude])), { "linux-x64": "agent", "mac-arm64": "agent,visual", "windows-x64": "agent,visual" });
	assert.deepEqual(Object.fromEntries(legs.map((leg) => [leg.platform, leg.browser_install])), { "linux-x64": "--with-deps", "mac-arm64": "", "windows-x64": "" });
	const step = (name) => standalone.steps.find((candidate) => candidate.name === name);
	const browsers = step("Keep the e2e browser in the runner's temp folder");
	assert.equal(browsers.run, 'echo "PLAYWRIGHT_BROWSERS_PATH=$RUNNER_TEMP/ms-playwright" >> "$GITHUB_ENV"\n');
	const key = "e2e-browsers-v2-${{ matrix.os }}-${{ runner.arch }}-${{ hashFiles('package-lock.json') }}";
	assert.equal(step("Restore the e2e browser").uses, "actions/cache/restore@v6");
	assert.deepEqual(step("Restore the e2e browser").with, { path: "${{ env.PLAYWRIGHT_BROWSERS_PATH }}", key });
	assert.equal(step("Save the e2e browser").uses, "actions/cache/save@v6");
	assert.equal(step("Save the e2e browser").if, "github.event_name == 'push' && steps.e2e-browser.outputs.cache-hit != 'true'");
	assert.deepEqual(step("Save the e2e browser").with, { path: "${{ env.PLAYWRIGHT_BROWSERS_PATH }}", key });
	for (const name of ["Keep the e2e browser in the runner's temp folder", "Restore the e2e browser", "Install the e2e browser", "e2e"]) assert.equal(step(name).if, undefined, `${name} runs on every leg`);
	assert.equal(step("Install the e2e browser").run, "npx e2e-web install chromium $BROWSER_INSTALL\n");
	const e2e = step("e2e");
	assert.equal(e2e.run, 'npx e2e run --exclude-tag "$EXCLUDE_TAGS" --retries 1 --max-failures 3 --reporter list,junit,markdown,ctrf');
	assert.deepEqual(e2e.env, { LH_E2E_SERVER: "standalone", E2E_TELEMETRY_DISABLED: "1", EXCLUDE_TAGS: "${{ matrix.e2e_exclude }}" }, "no token reaches PR code");
});

test("each leg uploads its own report and summary under the attempt, as the script reads them", () => {
	const uploads = standalone.steps.filter((step) => step.uses === "actions/upload-artifact@v7" && /^e2e-/.test(String(step.with.name)));
	assert.deepEqual(uploads.map((step) => step.with.name), ["e2e-report-${{ github.run_attempt }}-${{ matrix.platform }}", "e2e-summary-${{ github.run_attempt }}-${{ matrix.platform }}"]);
	for (const step of uploads) {
		assert.equal(step.if, "${{ !cancelled() }}", `${step.name} runs on every leg`);
		assert.equal(step.with["include-hidden-files"], true, `${step.name}: .e2e/ is hidden`);
	}
	const [report, summary] = uploads;
	assert.equal(report.with.path, ".e2e/report.json\n.e2e/junit.xml\n.e2e/ctrf.json\n.e2e/results\n", "never the app log, which holds a pairing link");
	assert.equal(summary.with.path, ".e2e/summary.md\n.e2e/ctrf.json\n");
	assert.equal(summary["continue-on-error"], true);
	assert.equal(summary.with["retention-days"], report.with["retention-days"], "a later attempt's comment reads an earlier attempt's summary");
	assert.deepEqual(pickArtifact(new Set(["e2e-summary-3-mac-arm64"]), "mac-arm64", 3), { name: "e2e-summary-3-mac-arm64", report: "e2e-report-3-mac-arm64", attempt: 3 });
});
