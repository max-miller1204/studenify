## settings.agent-options: Change the agent options

- Starts as: paired, empty; an instance of its own (it changes settings and puts none back)
- Surface: Settings → Agent
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `components/settings/agent-section.tsx`, `components/settings/search-menu-list.tsx`, `src/server/file-access.ts`, `src/server/search.ts`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Agent in its nav (`settings-nav-agent`).
  2. Change Concurrent worker requests (`input-worker-request-concurrency`, then Enter), the quizzing mode (Quizzing: Multiple choice or Free recall) and the tool toggles.
  3. Add a file-access folder (fill a path into `file-access-add`, which enables Add folder, then press `file-access-add-button`), pick a search engine (`search-engine-trigger`, then `engine-option-<id>`) and change the compaction threshold (`input-compaction-threshold`, then Enter).
  4. Close Settings (`settings-close`), open it again and press Agent (`settings-nav-agent`).
- Done when: every value is kept after reopening; the search engines show "· no key"
