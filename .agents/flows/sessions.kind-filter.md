## sessions.kind-filter: Filter sessions by kind

- Starts as: paired, with data (one teaching session)
- Surface: the sidebar
- Reader: browser
- Code folders: `components/sidebar.tsx`, `components/sidebar-folders.tsx`, `src/core/session-folders.ts`, `src/server/source-organization.ts`, `src/store/source-organization.ts`, `app/api/graph/sources/`
- Steps:
  1. Press Practice in the sidebar's filter (`kind-filter-practice`).
  2. Press All (`kind-filter-all`).
  3. Reload the page.
- Done when: "No practice sessions yet.", then the row again; the choice is kept after reload
