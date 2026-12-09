## session.answer-dont-know: Answer "I don't know"

- Starts as: paired, with data (a session with an open question)
- Surface: `/chat/<id>`
- Reader: browser
- Code folders: `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`, `components/question-dock.tsx`, `components/answered-card.tsx`, `components/confidence-rail.tsx`, `src/core/question-core.ts`, `src/core/plugin-submissions.ts`, `src/core/input-events.ts`, `src/core/native-messages.ts`, `components/plugin-submission-runner.ts`, `components/session.ts`, `components/ui/status-badge.tsx`, `src/core/answer-presentation.ts`
- Steps:
  1. Open the session at `/chat/<id>`.
  2. In the question dock, press I don't know (`[data-testid="question-dock"] >> role=button[name=/I don.t know/]`).
  3. Press Submit answer.
- Done when: after step 2, the confidence value (`confidence-value`) reads "—"; after step 3, the answered card (`answered-card`) shows "didn't know" (in capitals on screen) and "Answered “I don't know”." with no confidence row, then "zz-e2e acknowledged your answer", and the dock closes; in the model log, the request for this session's goal matched by rule `probe-acknowledges-answer` (other sessions' lines may be there) carries the probe result, which, parsed as JSON, has `dontKnow` true and no `answers`; `data/chats/<id>.json`, parsed, holds the saved answer with `dontKnow` true and `answers` empty
