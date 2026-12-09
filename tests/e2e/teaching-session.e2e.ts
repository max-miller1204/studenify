import { beforeEach, describe, test } from "@e2e-dev/web";
import type { Browser } from "@e2e-dev/web";
import { expect, type Screen } from "e2e";
import * as fs from "node:fs";
import { answerQuestion, turnSettled } from "./support/dock.ts";
import { instance, probeResults, sessionRequests, storedChat, type InstanceState } from "./support/instance.ts";

describe("teaching session", { session: "learner" }, () => {
	let state: InstanceState;
	let goal: string;

	beforeEach(async ({ app }) => {
		state = await instance(app.baseUrl);
		goal = `zz-e2e ${Date.now().toString(36)} why is the sky blue`;
		await app.open("/chat/new");
	});

	const startSession = ({ screen, browser }: { screen: Screen; browser: Browser }) => test.step("start a session from a goal", async () => {
		const input = screen.getByTestId("composer").getByRole("textbox");
		await input.fill(goal);
		await input.press("Enter");
		await browser.waitForURL(/\/chat\/chat_/, { timeout: 60_000 });
		await screen.getByTestId("question-dock").getByText("zz-e2e: which colour of sunlight scatters most in air?").waitFor({ timeout: 90_000 });
	});
	const answerBlue = ({ screen }: { screen: Screen; browser: Browser }) => test.step("answer Blue", () => answerQuestion(screen, /Blue$/, () => sessionRequests(state, goal).some((r) => r.rule === "probe-acknowledges-answer")));
	const reply = (screen: Screen) => screen.getByText(/zz-e2e acknowledged your answer/, { visible: true });

	test("a goal starts a session and the tutor asks about the files it read", async ({ screen, browser }) => {
		await startSession({ screen, browser });

		await test.step("the dock offers both options", async () => {
			const dock = screen.getByTestId("question-dock");
			await expect(dock.getByRole("radio")).toHaveCount(2);
			await expect(dock.getByRole("radio", /Blue$/)).toBeVisible();
			await expect(dock.getByRole("radio", /Red$/)).toBeVisible();
		});
		await test.step("each file reached the model as it is on disk", () => {
			const asked = sessionRequests(state, goal).find((r) => r.rule === "probe-asks-question");
			const toolResults = (asked?.request.messages ?? []).filter((m) => m.role === "tool").map((m) => typeof m.content === "string" ? m.content : JSON.stringify(m.content));
			expect(toolResults.slice(-2)).toEqual([fs.readFileSync(state.fixtureNoNewline, "utf8"), fs.readFileSync(state.fixture, "utf8")]);
		});
	});

	test("an answer reaches the tutor and its reply shows", async ({ screen, browser }) => {
		await startSession({ screen, browser });

		await answerBlue({ screen, browser });

		await test.step("the reply shows and the model got the graded answer", async () => {
			await expect(reply(screen)).toBeVisible({ timeout: 60_000 });
			await expect(screen.getByTestId("question-dock")).not.toBeVisible();
			const answered = sessionRequests(state, goal).find((r) => r.rule === "probe-acknowledges-answer");
			const result = answered?.request.messages?.at(-1);
			expect(result?.role).toBe("tool");
			const quiz = JSON.parse(String(result?.content)) as { kind: string; answers: Array<{ label: string }>; correct: boolean };
			expect(quiz.kind).toBe("quiz");
			expect(quiz.answers.map((a) => a.label)).toEqual(["Blue"]);
			expect(quiz.correct).toBe(true);
		});
		await test.step("the settled session stores the answer once", async () => {
			const chatId = new URL(await browser.url()).pathname.split("/").pop() ?? "";
			await turnSettled(browser, chatId);
			await expect.poll(() => JSON.stringify(storedChat(state, chatId)), { timeout: 10_000 }).toContain("acknowledged your answer");
			const stored = probeResults(state, chatId);
			expect(stored.toolCallId).toMatch(/^call_/);
			expect(stored.results).toHaveLength(1);
			await expect(screen.getByTestId("composer").getByRole("button", "Send")).toBeVisible({ timeout: 30_000 });
			await expect(screen.getByTestId("question-dock")).not.toBeVisible();
		});
	});

	test("the session is stored and survives a reload", async ({ screen, browser }) => {
		await startSession({ screen, browser });
		await answerBlue({ screen, browser });
		await reply(screen).waitFor({ timeout: 60_000 });
		const chatId = new URL(await browser.url()).pathname.split("/").pop() ?? "";

		await test.step("reload the page", () => browser.reload());

		await test.step("the reply shows again and the record holds the whole session", async () => {
			await expect(reply(screen)).toBeVisible({ timeout: 60_000 });
			for (const part of [goal, "E2E-FIXTURE-SKY", "zz-e2e: which colour", "acknowledged your answer"]) {
				await expect.poll(() => JSON.stringify(storedChat(state, chatId)), { timeout: 10_000 }).toContain(part);
			}
			expect(probeResults(state, chatId).results).toHaveLength(1);
		});
	});
});
