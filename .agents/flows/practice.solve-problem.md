## practice.solve-problem: Solve a practice problem

- Starts as: paired, with data (a practice session); a scenario with `problem` and `conclude` rules
- Surface: `/chat/<id>`
- Reader: browser
- Code folders: `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`, `components/practice-dock.tsx`, `components/practice-cards.tsx`, `src/core/practice-problems.ts`
- Steps:
  1. Open the session at `/chat/<id>`.
  2. Read the problem card.
  3. Write working in `[data-testid="practice-thinking-field"] >> role=textbox` and press Submit thinking (`practice-send`).
  4. Read the conclusion.
  5. Press Next problem (`next-problem-button`).
  6. With no text box focused (click the problem card first: Esc in the working box does nothing), press Esc, then Discard (`abort-turn-confirm`) in "Discard this problem?".
- Done when: the problem card, the conclude card with the model solution, the "Next problem" line; the discarded problem shows no solution
