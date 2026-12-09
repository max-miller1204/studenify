## sessions.delete: Delete a session

- Starts as: paired, with data (two sessions, one of them open)
- Surface: the sidebar
- Reader: browser
- Code folders: `components/sidebar.tsx`, `components/sidebar-folders.tsx`, `src/core/session-folders.ts`, `src/server/source-organization.ts`, `src/store/source-organization.ts`, `app/api/graph/sources/`, `components/session-deletion.ts`, `components/delete-session-dialog.tsx`, `app/api/chats/`, `src/store/deleted-openings.ts`, `src/core/session-delete-copy.ts`, `components/sidebar-keyboard.ts`
- Steps:
  1. Click the open session's row (`[data-testid="session-rows"] [data-session-id="<id>"]`) so it has focus, press Shift+F10 (act.mjs has no right-click), then press Delete… (`ctx-delete`).
  2. In "Delete session?", leave "Also remove its graph traces" (`delete-traces-checkbox`) off and press Delete (`delete-confirm`).
  3. Press Back.
  4. Delete the other session the same way, with "Also remove its graph traces" on.
- Done when: each deleted row is gone, the open transcript closes and `data/chats/<id>.json` is removed; the first delete leaves the other session untouched; Back does not reopen a deleted session
