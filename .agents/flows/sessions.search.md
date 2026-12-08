## sessions.search: Search sessions

- Starts as: paired, with data
- Surface: the sidebar
- Reader: browser
- Code folders: `components/sidebar.tsx`, `components/sidebar-folders.tsx`, `src/core/session-folders.ts`, `src/server/source-organization.ts`, `src/store/source-organization.ts`, `app/api/graph/sources/`, `src/core/fuzzy.ts`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Focus Search sessions (`session-search`, or Ctrl+Shift+F).
  2. Type part of a session's title.
  3. Press ArrowDown, then Enter.
- Done when: the list shows only matches; Enter opens that session
