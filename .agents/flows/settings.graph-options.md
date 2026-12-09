## settings.graph-options: Turn graph rendering off and on

- Starts as: paired, empty
- Surface: Settings → Graph, then `/`
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `components/settings/appearance-section.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `app/page.tsx`, `components/minimal-home.tsx`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Graph in its nav (`settings-nav-graph`).
  2. Turn Graph rendering off, close Settings and go Home (`/`).
  3. Open Settings → Graph again and turn Graph rendering on; go Home.
  4. Change Extraction and the chunk budget.
  5. Close Settings (Esc), open it again and press Graph (`settings-nav-graph`).
- Done when: Home shows the text summary with rendering off and the graph with it on; the values are kept after reopening
