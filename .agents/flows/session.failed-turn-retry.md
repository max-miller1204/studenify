## session.failed-turn-retry: Retry a failed turn

- Starts as: paired, empty; on an instance of its own whose fake model was set to fail in Setup
- Surface: `/chat/<id>`
- Reader: browser
- Code folders: `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`
- Steps:
  1. Open `/chat/new`.
  2. Type a goal in `[data-testid="composer"] >> role=textbox` and press Enter.
  3. Read "Something went wrong".
  4. Press Retry (`retry-failed-turn`).
- Done when: "Something went wrong" with Retry; Retry sends again and shows the error again while the fail mode stays on; no half-written record
