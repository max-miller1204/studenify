## sessions.folders: Make, rename, nest and delete folders

- Starts as: paired, empty
- Surface: the sidebar
- Reader: browser
- Code folders: `components/sidebar.tsx`, `components/sidebar-folders.tsx`, `src/core/session-folders.ts`, `src/server/source-organization.ts`, `src/store/source-organization.ts`, `app/api/graph/sources/`
- Steps:
  1. Press Add folder in the sidebar, type a name, press Enter.
  2. In the folder's menu, press Rename and type a new name.
  3. In the folder's menu, press New subfolder and name it.
  4. In the subfolder's menu, press Delete (it is empty).
  5. Reload the page.
- Done when: the folder rows appear, rename, nest and go; their open state is kept after reload
