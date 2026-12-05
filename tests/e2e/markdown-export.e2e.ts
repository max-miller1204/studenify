import { beforeEach, describe, test } from "@e2e-dev/web";
import { expect } from "e2e";
import * as fs from "node:fs";
import { instance, storedChat, type InstanceState } from "./support/instance.ts";

// Export as Markdown names the download from the session's title. An accented
// title keeps its base letters ("Résumé" → resume), not a dash per accent.
describe("session markdown export", { session: "learner" }, () => {
	let state: InstanceState;

	beforeEach(async ({ app }) => {
		state = await instance(app.baseUrl);
		await app.open("/chat/new");
	});

	test("an accented title names the downloaded file with its base letters", async ({ screen, browser }) => {
		const input = screen.getByTestId("composer").getByRole("textbox");
		await input.fill(`zz-e2e ${Date.now().toString(36)} export me`);
		await input.press("Enter");
		await browser.waitForURL(/\/chat\/chat_/, { timeout: 60_000 });
		const chatId = new URL(await browser.url()).pathname.split("/").pop() ?? "";
		const row = browser.locator(`[data-testid="session-rows"] [data-session-id="${chatId}"]`);

		// Rename through the session menu, the way a learner does.
		const title = "Résumé of Gödel’s Théorème";
		await row.press("Shift+F10");
		await screen.getByRole("button", "Rename").tap();
		const rename = screen.getByTestId("session-rename-input");
		await rename.fill(title);
		await rename.press("Enter");
		await expect.poll(() => storedChat(state, chatId).title, { timeout: 10_000 }).toBe(title);

		await row.press("Shift+F10");
		const file = await browser.waitForDownload(() => screen.getByTestId("ctx-export-md").tap());

		expect(file.suggestedFilename).toBe("resume-of-godel-s-theoreme.md");
		expect(fs.readFileSync(file.absolutePath, "utf8").startsWith(`# ${title}\n`)).toBe(true);
	});
});
