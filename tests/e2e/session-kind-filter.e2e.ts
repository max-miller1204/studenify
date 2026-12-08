import { describe, test } from "@e2e-dev/web";
import { expect } from "e2e";

describe("session kind filter", { session: "learner" }, () => {
	test("a filter that hides every session names the kind it is missing", async ({ app, screen, browser }) => {
		const goal = `zz-e2e ${Date.now().toString(36)} why is the sky blue`;
		await app.open("/chat/new");
		const input = screen.getByTestId("composer").getByRole("textbox");
		await input.fill(goal);
		await input.press("Enter");
		await browser.waitForURL(/\/chat\/chat_/, { timeout: 60_000 });
		const row = screen.getByTestId("session-row").filter({ hasText: goal });
		await expect(row).toBeVisible({ timeout: 90_000 });

		await screen.getByTestId("kind-filter-practice").click();
		try {
			const list = screen.getByTestId("session-list");
			await expect(list).toContainText("No practice sessions yet.");
			await expect(list).not.toContainText("No sessions yet.");
			await expect(screen.getByTestId("session-row")).toHaveCount(0);
			await app.screenshot("practice-filter-empty");
		} finally {
			await screen.getByTestId("kind-filter-all").click();
		}
		await expect(row).toBeVisible();
	});
});
