import { test } from "@e2e-dev/web";
import { expect } from "e2e";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const marker = path.join(os.tmpdir(), `studenify-p3-flaky-${process.env.GITHUB_RUN_ID ?? "local"}-${process.env.GITHUB_RUN_ATTEMPT ?? "1"}`);

test("P3 throwaway: fails on its first try only", async () => {
	const firstTry = !fs.existsSync(marker);
	if (firstTry) fs.writeFileSync(marker, "");
	expect(firstTry).toBe(false);
});
