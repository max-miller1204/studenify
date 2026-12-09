## sessions.rename: Rename a session from its row

- Starts as: paired, with data
- Surface: the sidebar
- Reader: browser
- Code folders: `components/sidebar.tsx`, `components/sidebar-folders.tsx`, `src/core/session-folders.ts`, `src/server/source-organization.ts`, `src/store/source-organization.ts`, `app/api/graph/sources/`, `app/api/chats/`, `components/sidebar-keyboard.ts`
- Steps:
  1. Click a session row (`[data-testid="session-rows"] [data-session-id="<id>"]`) so it has focus, then press Shift+F10 (act.mjs has no right-click).
  2. Press Rename (`ctx-rename`).
  3. Fill the name field (`session-rename-input`) with a new name and press Enter.
- Done when: the new name on the row and in the top bar; the record's title changed
