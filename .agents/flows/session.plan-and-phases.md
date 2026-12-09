## session.plan-and-phases: Go from probing to a plan and teaching

- Starts as: paired, empty; a scenario that scripts `probe_done`, `plan_init` and `quiz`
- Surface: `/chat/<id>`
- Reader: browser
- Code folders: `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`, `components/question-dock.tsx`, `components/answered-card.tsx`, `components/confidence-rail.tsx`, `src/core/question-core.ts`, `components/plan-block.tsx`, `components/plan-window.tsx`, `components/phase-divider.tsx`, `src/core/plan-blocks.ts`, `src/core/plan-tree.ts`, `src/core/phases.ts`
- Steps:
  1. Open `/chat/new`.
  2. Type a goal in the composer (`[data-testid="composer"] >> role=textbox`) that holds `zz-e2e` and is a goal text not used before in this instance (the fake model fires each `times: 1` scenario rule once per goal text), then press Enter.
  3. Answer the probe questions until the prober finishes and the teacher posts a plan.
  4. Open the plan chip (`plan-chip`).
  5. Press "Check your understanding" (`teach-check-reveal`) to open the quiz, then answer it.
- Done when: dividers probe → plan → teach, the plan block and its popup, the teach-phase quiz
