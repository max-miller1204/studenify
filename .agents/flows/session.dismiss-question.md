## session.dismiss-question: Dismiss an open question

- Starts as: paired, with data (a session with an open question)
- Surface: `/chat/<id>`
- Reader: browser
- Code folders: `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`, `components/question-dock.tsx`, `components/answered-card.tsx`, `components/confidence-rail.tsx`, `src/core/question-core.ts`, `components/abort-turn-dialog.tsx`, `src/server/dismissal-park.ts`
- Steps:
  1. Open the session at `/chat/<id>`.
  2. With no text box focused (click a tutor message first: Esc in the dock's thinking box does nothing), press Esc.
  3. In "Dismiss this question?", press Dismiss (`abort-turn-confirm`).
- Done when: the dock closes; the question shows as dismissed in the transcript and in `data/chats/<id>.json`
