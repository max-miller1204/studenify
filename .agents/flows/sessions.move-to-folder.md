## sessions.move-to-folder: Move a session into a folder

- Starts as: paired, with data (a session and a folder)
- Surface: the sidebar
- Reader: browser
- Code folders: `components/sidebar.tsx`, `components/sidebar-folders.tsx`, `src/core/session-folders.ts`, `src/server/source-organization.ts`, `src/store/source-organization.ts`, `app/api/graph/sources/`, `src/server/source-deletion.ts`
- Steps:
  1. Drag a session row onto a folder.
  2. Open the folder's menu and press Delete.
  3. Choose to keep or delete its sessions.
- Done when: the session sits under the folder; the folder's delete dialog offers to keep or delete its sessions
