## session.answer-question: Answer the tutor's question

- Starts as: paired, with data (a session with an open question)
- Surface: `/chat/<id>`
- Reader: browser
- Code folders: `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`, `components/question-dock.tsx`, `components/answered-card.tsx`, `components/confidence-rail.tsx`, `src/core/question-core.ts`
- Steps:
  1. In the question dock (`question-dock`), pick "B Blue" (the radio named /Blue/).
  2. Move the confidence slider.
  3. Type in "Your thinking".
  4. Press Submit answer.
- Done when: the answered card, then "zz-e2e acknowledged your answer", and the dock closes; the probe result in the model log names Blue; `data/chats/<id>.json` holds the answer
