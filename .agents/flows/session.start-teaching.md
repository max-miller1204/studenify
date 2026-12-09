## session.start-teaching: Start a teaching session

- Starts as: paired, empty
- Surface: `/chat/new` → `/chat/<id>`
- Reader: browser
- Code folders: `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`, `components/question-dock.tsx`, `components/answered-card.tsx`, `components/confidence-rail.tsx`, `src/core/question-core.ts`, `components/new-session.tsx`
- Steps:
  1. Press Teaching in the sidebar (`new-session`), or open `/chat/new`.
  2. Type a goal in the composer (`[data-testid="composer"] >> role=textbox`, or `label=What do you want to learn?`) that holds `zz-e2e` and is a goal text not used before in this instance (the fake model fires each `times: 1` scenario rule once per goal text), then press Enter.
  3. Wait for `/chat/chat_` in the URL.
- Done when: the URL is `/chat/chat_…`; a read card for each fixture file the scenario reads; the question dock (`question-dock`) offers Red, Blue and "I don't know"; a row in the sidebar (`session-row`); `data/chats/<id>.json` holds the goal; the model log shows `probe-reads-fixture` then `probe-asks-question`
