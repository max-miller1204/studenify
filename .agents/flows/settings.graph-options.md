## settings.graph-options: Turn graph rendering off and on

- Starts as: paired, empty (no teaching or practice session, proposition, chain or imported note yet: the text summary's hint shows only then)
- Surface: Settings → Graph, then `/`
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `components/settings/appearance-section.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `app/page.tsx`, `components/minimal-home.tsx`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Graph in its nav (`settings-nav-graph`).
  2. Turn Graph rendering off (`role=switch[name="graph rendering enabled"]`), close Settings (`settings-close`) and go Home (`/`).
  3. Open Settings → Graph again and turn Graph rendering on; close Settings and go Home.
  4. Open Settings → Graph again; change Extraction (`role=switch[name="extraction enabled"]`) and the chunk budget (`input-chunk-tokens`, then Enter to commit).
  5. Close Settings (`settings-close`), open it again and press Graph (`settings-nav-graph`).
  6. Put the defaults back (`src/core/settings.ts`), which `empty` and the graph flows rely on: turn Extraction on and set the chunk budget to 4096 (`input-chunk-tokens`, then Enter); close Settings (`settings-close`).
- Done when: Home shows the text summary (`knowledge-summary`) with rendering off, reading "Nothing mapped yet. Start a session to begin learning.", and the graph with it on; the values are kept after reopening; after step 6 Extraction is on and the chunk budget 4096
