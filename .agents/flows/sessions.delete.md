## sessions.delete: Delete a session

- Starts as: paired, with data (two sessions, one of them open)
- Surface: the sidebar
- Reader: browser
- Code folders: `components/sidebar.tsx`, `components/sidebar-folders.tsx`, `src/core/session-folders.ts`, `src/server/source-organization.ts`, `src/store/source-organization.ts`, `app/api/graph/sources/`, `components/session-deletion.ts`, `components/delete-session-dialog.tsx`, `app/api/chats/`, `src/store/deleted-openings.ts`, `src/core/session-delete-copy.ts`, `components/sidebar-keyboard.ts`
- Steps:
  1. Open the open session's row menu (right-click, or Shift+F10) and press Delete… (`ctx-delete`).
  2. Leave "Also remove its graph traces" off and confirm.
  3. Press Back.
  4. Delete the other session the same way, with "Also remove its graph traces" on.
- Done when: each deleted row is gone, the open transcript closes and `data/chats/<id>.json` is removed; the first delete leaves the other session untouched; Back does not reopen a deleted session
