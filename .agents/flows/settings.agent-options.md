## settings.agent-options: Change the agent options

- Starts as: paired, empty
- Surface: Settings → Agent
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `components/settings/agent-section.tsx`, `components/settings/search-menu-list.tsx`, `src/server/file-access.ts`, `src/server/search.ts`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Agent in its nav (`settings-nav-agent`).
  2. Change Concurrent worker requests, the quizzing mode and the tool toggles.
  3. Add a file-access folder, pick a search engine and change the compaction threshold.
  4. Close Settings (Esc), open it again and press Agent (`settings-nav-agent`).
- Done when: every value is kept after reopening; the search engines show "· no key"
