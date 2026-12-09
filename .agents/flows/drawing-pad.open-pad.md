## drawing-pad.open-pad: Open the drawing pad

- Starts as: paired, with data (a session with an open question); Drawing Pad turned on in Settings → Core plugins
- Surface: `/chat/<id>`
- Reader: browser
- Code folders: `app/plugins/`, `app/api/plugins/`, `components/plugin-manager.ts`, `components/plugin-view.tsx`, `components/plugin-chrome.tsx`, `components/plugins.tsx`, `src/server/plugins.ts`, `src/server/plugin-host.ts`, `src/server/plugin-transport.ts`, `src/core/plugins.ts`, `plugins/drawing-pad/`, `components/plugin-surfaces.tsx`, `components/plugin-surface-shell.tsx`, `components/keyboard-shortcuts.tsx`, `components/plugin-shortcuts.tsx`, `src/core/plugin-shortcuts.ts`, `src/core/keyboard.ts`
- Steps:
  1. Open the session at `/chat/<id>`.
  2. Press Draw (Ctrl+Shift+D).
  3. Switch between pen, eraser and hand.
  4. Close the pad.
- Done when: the Drawing pad shows the question read-only with its tools
