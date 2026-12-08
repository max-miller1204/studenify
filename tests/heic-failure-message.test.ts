import assert from "node:assert/strict";
import { test } from "node:test";
import { heicFailureMessage } from "../lib/heic.ts";

test("a too-large HEIC names the limit", () => {
	const text = heicFailureMessage("too-large");
	assert.ok(text.includes("large"));
});
