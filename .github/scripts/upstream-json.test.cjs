// upstream.json records the last upstream release reviewed for ports
// (docs/fork-workflow.md, "Upstream releases"). This keeps its shape: exactly
// the documented fields, a stable vX.Y.Z tag and a full commit SHA.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const FILE = path.join(__dirname, "..", "..", "upstream.json");
const FIELDS = ["$comment", "repository", "lastReviewedRelease", "lastReviewedCommit"];

function load() {
	return JSON.parse(fs.readFileSync(FILE, "utf8"));
}

test("upstream.json is a JSON object with exactly the documented fields", () => {
	const record = load();
	assert.equal(typeof record, "object");
	assert.ok(record !== null && !Array.isArray(record), "upstream.json must hold an object");
	assert.deepEqual(Object.keys(record).sort(), [...FIELDS].sort());
	for (const field of FIELDS) assert.equal(typeof record[field], "string", `${field} must be a string`);
});

test("repository names the upstream repository", () => {
	assert.equal(load().repository, "amosblomqvist/learnharness");
});

test("lastReviewedRelease is a stable release tag", () => {
	assert.match(load().lastReviewedRelease, /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
});

test("lastReviewedCommit is a full commit SHA", () => {
	assert.match(load().lastReviewedCommit, /^[0-9a-f]{40}$/);
});

test("$comment points to the docs", () => {
	assert.match(load().$comment, /docs\/fork-workflow\.md/);
});
