## session.start-from-home: Start a session from Home

- Starts as: paired, empty
- Surface: `/` → `/chat/<id>`
- Reader: browser
- Code folders: `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`, `components/home.tsx`, `components/start-session.ts`
- Steps:
  1. Open `/` and pick Teach mode.
  2. Type a goal in `label=What do you want to learn?` (not `placeholder=`) that holds `zz-e2e` and is a goal text not used before in this instance.
  3. Press Start session.
  4. Wait for `/chat/chat_` in the URL.
- Done when: the URL is `/chat/chat_…`; a read card for each fixture file the scenario reads; the question dock (`question-dock`) offers Red, Blue and "I don't know"; a row in the sidebar; `data/chats/<id>.json` holds the goal; the model log shows `probe-reads-fixture` then `probe-asks-question`
