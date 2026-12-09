## sessions.list-order: See sessions ordered by activity

- Starts as: paired, empty
- Surface: the sidebar
- Reader: browser
- Code folders: `components/sidebar.tsx`, `components/sidebar-folders.tsx`, `src/core/session-folders.ts`, `src/server/source-organization.ts`, `src/store/source-organization.ts`, `app/api/graph/sources/`, `app/api/chats/`, `src/server/chats.ts`
- Steps:
  1. Start three teaching sessions from /chat/new: fill the composer (`[data-testid="composer"] >> role=textbox`) with a goal that holds `zz-e2e` and a goal text of its own, and press Enter.
  2. Open the oldest and send a message in it (the same composer target).
  3. Read the sidebar's rows.
- Done when: rows newest first with their times; the oldest moves to the top after its turn
