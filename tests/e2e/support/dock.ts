import { expect, type Screen } from "e2e";
import { test, type Browser } from "@e2e-dev/web";
import { probeResults, storedChat, type InstanceState } from "./instance.ts";

export async function turnSettled(browser: Browser, chatId: string) {
	await expect.poll(() => browser.evaluate(async (id: string) => {
		const record = (await (await fetch(`/api/chats/${id}`)).json()) as { turnInFlight?: unknown };
		return !record.turnInFlight;
	}, chatId), { timeout: 30_000 }).toBe(true);
}

export async function dockAcceptsAnswers(browser: Browser) {
	await expect.poll(() => browser.evaluate(() => {
		const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
		document.body.dispatchEvent(enter);
		return enter.defaultPrevented;
	}), { timeout: 30_000 }).toBe(true);
}

export async function answerQuestion(screen: Screen, label: RegExp, answered: () => boolean) {
	const dock = screen.getByTestId("question-dock");
	const option = dock.getByRole("radio", label);
	await option.check();
	await expect(option).toBeChecked();
	let presses = 0;
	let pressAgainAt = 0;
	let hiddenSince: number | undefined;
	let hiddenAfterPress = false;
	for (;;) {
		if (answered()) return;
		const open = await dock.isVisible();
		const now = Date.now();
		if (!open) {
			if (presses > 0) hiddenAfterPress = true;
			hiddenSince ??= now;
			if (now - hiddenSince > 30_000) throw new Error("the question dock closed, but the answer never reached the model and the dock did not come back");
		} else if (hiddenAfterPress) {
			if (answered()) return;
			throw new Error("the question dock came back after the answer was submitted: the app refused the answer");
		} else {
			hiddenSince = undefined;
			if (now >= pressAgainAt) {
				if (presses >= 6) throw new Error(`the question dock was still open after ${presses} presses of Submit answer`);
				if (presses > 0) await option.check({ timeout: 5000 }).catch(() => {});
				if (answered()) return;
				presses++;
				const clicked = await dock.getByRole("button", "Submit answer").click({ timeout: 5000 }).then(() => true, () => false);
				pressAgainAt = Date.now() + (clicked ? 8000 : 3000);
			}
		}
		await new Promise((r) => setTimeout(r, 250));
	}
}

export function answerStoredOnce(screen: Screen, browser: Browser, state: InstanceState) {
	return test.step("the settled session stores the answer once", async () => {
		const chatId = new URL(await browser.url()).pathname.split("/").pop() ?? "";
		await turnSettled(browser, chatId);
		await expect.poll(() => JSON.stringify(storedChat(state, chatId)), { timeout: 10_000 }).toContain("acknowledged your answer");
		const stored = probeResults(state, chatId);
		expect(stored.toolCallId).toMatch(/^call_/);
		expect(stored.results).toHaveLength(1);
		await expect(screen.getByTestId("composer").getByRole("button", "Send")).toBeVisible({ timeout: 30_000 });
		await expect(screen.getByTestId("question-dock")).not.toBeVisible();
	});
}
