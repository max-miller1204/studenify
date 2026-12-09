## session.malformed-question: Retry a malformed question

- Starts as: paired, empty; a scenario whose tutor sends broken `probe` arguments
- Surface: `/chat/<id>`
- Reader: browser
- Code folders: `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`, `components/malformed-question.tsx`, `src/core/argument-heal.ts`
- Steps:
  1. Open `/chat/new`.
  2. Send a fresh goal (Targets).
  3. Read the malformed-question card.
  4. Press Retry question on it (`retry-malformed-question`).
- Done when: the malformed-question card shows; Retry asks again
