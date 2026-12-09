## sessions.list-order: See sessions ordered by activity

- Starts as: paired, empty
- Surface: the sidebar
- Reader: browser
- Code folders: `components/sidebar.tsx`, `components/sidebar-folders.tsx`, `src/core/session-folders.ts`, `src/server/source-organization.ts`, `src/store/source-organization.ts`, `app/api/graph/sources/`, `app/api/chats/`, `src/server/chats.ts`, `components/new-session.tsx`
- Steps:
  1. Open `/`. Start three teaching sessions from the sidebar: each time, press Teaching (`new-session`), wait for `/chat/new` in the URL, and send a fresh goal (Targets).
  2. Open the oldest and answer its open question: pick an option in the question dock and press Submit answer (each session ends with its question open, Starting states); that answer is its turn.
  3. Read the sidebar's rows.
- Done when: each press of Teaching opened `/chat/new`; rows newest first with their times; the oldest moves to the top after its turn
