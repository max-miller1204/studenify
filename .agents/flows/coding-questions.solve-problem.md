## coding-questions.solve-problem: Solve a coding problem

- Starts as: paired, empty; Coding questions turned on in Settings → Core plugins; a scenario with a `coding_problem` rule
- Surface: `/chat/<id>`
- Reader: browser
- Code folders: `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`, `app/plugins/`, `app/api/plugins/`, `components/plugin-manager.ts`, `components/plugin-view.tsx`, `components/plugin-chrome.tsx`, `components/plugins.tsx`, `src/server/plugins.ts`, `src/server/plugin-host.ts`, `src/server/plugin-transport.ts`, `src/core/plugins.ts`, `plugins/coding-questions/`, `components/plugin-problem-dock.tsx`, `components/plugin-submission-runner.ts`, `src/agent/plugin-problem-tools.ts`, `src/server/plugin-problems.ts`
- Steps:
  1. Start a practice session (`new-session-practice`) with a text not used before in this instance.
  2. When the tutor poses a coding problem, write code in the dock's editor.
  3. Press Submit; there is no Run button, the tests run on each submit.
  4. Wait for the tutor to conclude the problem.
- Done when: the attempt shows Tests passed, Tests failed or Could not run; the model solution shows only in the conclusion card, once the tutor concludes
