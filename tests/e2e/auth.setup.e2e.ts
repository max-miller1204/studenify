import { test } from "@e2e-dev/web";
import { expect } from "e2e";
import { pairWithCode } from "./support/pair.ts";

test.setup("pair the browser as the learner", { sessions: ["learner"] }, async ({ app, screen, session, browser }) => {
	await app.open("/pair");

	await pairWithCode(screen);

	await expect(screen.getByTestId("settings-entry")).toBeVisible({ timeout: 60_000 });
	await expect(browser).not.toHaveURL(/\/pair/);
	await session.save("learner");
});
