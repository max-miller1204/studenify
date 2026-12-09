## session.answer-dont-know: Answer "I don't know"

- Starts as: paired, with data (a session with an open question)
- Surface: `/chat/<id>`
- Reader: browser
- Code folders: `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`, `components/question-dock.tsx`, `components/answered-card.tsx`, `components/confidence-rail.tsx`, `src/core/question-core.ts`, `src/core/plugin-submissions.ts`, `src/core/input-events.ts`, `src/core/native-messages.ts`
- Steps:
  1. Open the session at `/chat/<id>`.
  2. In the question dock, press I don't know (`[data-testid="question-dock"] >> role=button[name=/I don.t know/]`).
  3. Press Submit answer.
- Done when: after step 2, the I don't know row's dashed border takes the primary colour and its round mark fills in, the confidence slider fades, and its value (`confidence-value`) reads "—"; after step 3, the answered card (`answered-card`) shows the badge "didn't know" (in capitals), the line "Answered “I don't know”." and no confidence row, and no option shows as chosen: Blue shows only the correct-answer mark (a green check and a faint green border, its label grey like Red's), and no option has a tinted fill or a cross; then "zz-e2e acknowledged your answer", and the dock closes; in the model log, the line with rule `probe-acknowledges-answer` carries the probe result as its request's last `tool` message, whose text, parsed as JSON, has `dontKnow` true and no `answers`, `confidence` or `correct` field; in `data/chats/<id>.json`, parsed, the probe tool result's `details` (the saved answer) has `dontKnow` true, `answers` empty, `correct` false and no `confidence` field
