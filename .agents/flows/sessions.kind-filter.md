## sessions.kind-filter: Filter sessions by kind

- Starts as: paired, with data (one teaching session, no folders: an empty folder still shows under the Practice filter)
- Surface: the sidebar
- Reader: browser
- Code folders: `components/sidebar.tsx`, `components/sidebar-folders.tsx`, `src/core/session-folders.ts`, `src/server/source-organization.ts`, `src/store/source-organization.ts`, `app/api/graph/sources/`
- Steps:
  1. Press Practice in the sidebar's filter (`kind-filter-practice`).
  2. Reload the page.
  3. Press All (`kind-filter-all`); this also puts back the default the browser keeps (`lh:session-kind-filter`) for later flows.
- Done when: after the reload Practice is still selected (the selection is only a CSS highlight, so read it from the screenshot) and the list shows "No practice sessions yet." with no session row; after All the teaching session's row is back
