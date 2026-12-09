import type { E2EConfig } from "e2e";
import { web } from "@e2e-dev/web";
import { claudeCode, codex } from "@e2e-dev/acp";
import { github } from "@e2e-dev/github";
import { chatgpt } from "e2e/oauth/chatgpt";
import { LAUNCH_ID_ENV, launchIdForConfig, pairingCode } from "./tests/e2e/support/instance.ts";

const launchId = launchIdForConfig();

const context = [
	"LearnHarness is a tutoring app. A session (a chat) starts from a goal the learner types in the composer on /chat/new.",
	"The tutor asks questions in the question dock under the transcript; the learner picks an option and submits.",
	"The sidebar lists sessions and folders; Settings holds models, providers and devices.",
].join(" ");
const fakeModel = [
	"The tutor is a scripted fake model: a goal containing zz-e2e gets two file reads, one question and an acknowledgement; anything else gets 'zz-e2e fallback reply.'.",
	"Not bugs: that fallback reply, 'Updates unavailable' in the sidebar footer, and a GET /api/stt/token 503 (dictation has no key) only when a composer that uses the dictation hook mounts or when dictation starts, never on /pair or a signed-out page.",
].join(" ");

export default {
	tests: "tests/e2e/**/*.e2e.ts",
	timeout: 180_000,
	targets: [
		{
			engine: web({ viewport: { width: 1280, height: 900 }, locale: "en-US", timezoneId: "UTC", reducedMotion: "reduce" }),
			app: {
				url: "http://127.0.0.1:0",
				readyUrl: "http://127.0.0.1:{port}/api/health",
				command: {
					executable: "node",
					args: ["tests/e2e/support/serve.ts", "{port}"],
					env: { [LAUNCH_ID_ENV]: launchId },
					inheritEnv: ["LH_E2E_SERVER", "LH_E2E_SCENARIO"],
					startupTimeout: 240_000,
					shutdownTimeout: 20_000,
					log: ".e2e/logs/app.log",
				},
			},
		},
	],
	agents: {
		default: { executor: claudeCode({ model: "sonnet" }), model: chatgpt("gpt-6-luna"), context },
		codex: { executor: codex(), model: chatgpt("gpt-6-luna"), context },
		chatgpt: { model: chatgpt("gpt-6-luna"), context: `${context} ${fakeModel}`, maxSteps: 40, maxModelCalls: 40 },
	},
	secrets: { "pairing-code": () => pairingCode(launchId) },
	reporters: ["list", "ctrf", github()],
} satisfies E2EConfig;
