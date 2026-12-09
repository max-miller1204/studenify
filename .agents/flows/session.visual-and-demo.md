## session.visual-and-demo: Open a visual or a demo

- Starts as: paired, empty; a scenario with `visual` and `demo` rules and scripted sub-agent replies
- Surface: `/chat/<id>`
- Reader: browser
- Code folders: `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`, `components/artifacts/visual-card.tsx`, `components/artifacts/demo-card.tsx`, `components/artifacts/job-card.tsx`, `src/agent/subagents/`, `app/api/jobs/`
- Steps:
  1. Open `/chat/new`.
  2. Type a goal in the composer (`[data-testid="composer"] >> role=textbox`) that holds `zz-e2e` and is a goal text not used before in this instance (the fake model fires each `times: 1` scenario rule once per goal text), then press Enter.
  3. On a visual card, press Open figure fullscreen (`visual-open`); a demo card has no full screen, only Invert colors and Download as HTML.
- Done when: the visual or demo card renders
