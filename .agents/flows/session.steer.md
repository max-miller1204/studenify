## session.steer: Steer a running turn

- Starts as: paired, empty
- Surface: `/chat/<id>`
- Reader: browser
- Code folders: `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`, `components/queued-steers.tsx`
- Steps:
  1. Open `/chat/new`.
  2. Send a fresh goal (Targets) that holds `zz-e2e slow`.
  3. Within the reply's 5-second hold, type a second message in the composer (Targets) and press Enter.
- Done when: the message shows as a queued steer, then as a steer card; `data/chats/<id>.json` holds it
