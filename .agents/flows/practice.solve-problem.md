## practice.solve-problem: Solve a practice problem

- Starts as: paired, with data (a practice session); a scenario with `problem` and `conclude` rules
- Surface: `/chat/<id>`
- Reader: browser
- Code folders: `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`, `components/practice-dock.tsx`, `components/practice-cards.tsx`, `src/core/practice-problems.ts`
- Steps:
  1. Read the problem card.
  2. Write working in the practice dock and send it.
  3. Read the conclusion.
  4. Press Next problem.
  5. Press Esc on the next problem to discard it.
- Done when: the problem card, the conclude card with the model solution, the "Next problem" line
