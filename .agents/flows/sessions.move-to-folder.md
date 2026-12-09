## sessions.move-to-folder: Move a session into a folder

- Starts as: paired, with data (a session and a folder)
- Surface: the sidebar
- Reader: browser
- Code folders: `components/sidebar.tsx`, `components/sidebar-folders.tsx`, `src/core/session-folders.ts`, `src/server/source-organization.ts`, `src/store/source-organization.ts`, `app/api/graph/sources/`, `src/server/source-deletion.ts`
- Steps:
  1. Drag a session row onto a folder (act.mjs cannot drag, so this flow stays blocked for the verifier).
  2. Click the folder's row (`role=button[name="Collapse folder <name>"]`, or "Expand folder <name>") so it has focus, press Shift+F10 and press Delete (`folder-ctx-delete`).
  3. In "Delete folder?" (`delete-folder-dialog`), read the sessions it names, leave "Also remove their graph traces" (`delete-traces-checkbox`) off, and press Cancel (`delete-cancel`) or Delete (`delete-confirm`).
- Done when: the session sits under the folder; the folder's delete dialog names the sessions inside, which a Delete removes with the folder, and offers only to also remove their graph traces
