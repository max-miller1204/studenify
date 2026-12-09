## session.stop-turn: Stop a running turn

- Starts as: paired, empty
- Surface: `/chat/<id>`
- Reader: browser
- Code folders: `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`, `components/abort-turn-dialog.tsx`, `app/api/activity/`, `src/server/turn-liveness.ts`, `components/keyboard-shortcuts.tsx`
- Steps:
  1. Open `/chat/new`.
  2. Type a goal in the composer (`[data-testid="composer"] >> role=textbox`) that holds `zz-e2e hang` and is a goal text not used before in this instance (the fake model fires each `times: 1` scenario rule once per goal text), then press Enter.
  3. While the turn runs, press Stop (`role=button[name="Stop"]`), or press Esc.
  4. In "Abort this turn?", press Abort (`abort-turn-confirm`).
- Done when: the Stop button turns back to Send and the composer is free (the hang reply has no tool call, so no stopped marker shows); `POST /api/activity/abort` answered 200, if the log shows it
