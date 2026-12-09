## session.answer-dont-know: Answer "I don't know"

- Starts as: paired, with data (a session with an open question)
- Surface: `/chat/<id>`
- Reader: browser
- Code folders: `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`, `components/question-dock.tsx`, `components/answered-card.tsx`, `components/confidence-rail.tsx`, `src/core/question-core.ts`
- Steps:
  1. Open the session at `/chat/<id>`.
  2. In the question dock, press I don't know (`[data-testid="question-dock"] >> role=button[name="I don't know"]`). It is a toggle and shows as picked; the confidence slider (`confidence-slider`) turns disabled and its value (`confidence-value`) shows "—".
  3. Press Submit answer.
- Done when: the answered card (`answered-card`) with the badge "didn't know" (shown in capitals) and the line "Answered “I don't know”.", no option picked and no confidence row; then "zz-e2e acknowledged your answer", and the dock closes; the probe result in the model log (rule `probe-acknowledges-answer`) holds `"dontKnow":true` and names no option; `data/chats/<id>.json` holds the answer with `dontKnow: true` and `answers: []`
