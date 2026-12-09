import { expect, type Screen } from "e2e";
import type { Browser } from "@e2e-dev/web";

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
	const closes = async (timeout: number) => {
		if (!(await expect(dock).not.toBeVisible({ timeout }).then(() => true, () => false))) return false;
		let reached = false;
		await expect.poll(async () => {
			reached = answered();
			return reached || (await dock.isVisible());
		}, { timeout: 30_000, message: "the question dock closed, but the answer never reached the model and the dock did not come back" }).toBe(true);
		return reached;
	};
	for (let press = 1; ; press++) {
		const clicked = await dock.getByRole("button", "Submit answer").click({ timeout: 5000 }).then(() => true, () => false);
		if (await closes(clicked ? 8000 : 3000)) return;
		if (press >= 6) throw new Error(`the question dock was still open after ${press} presses of Submit answer`);
	}
}
