## drawing-pad.settings: Change the drawing pad settings

- Starts as: paired, empty; Drawing Pad turned on in Settings → Core plugins
- Surface: Settings → Drawing Pad
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `app/plugins/`, `app/api/plugins/`, `components/plugin-manager.ts`, `components/plugin-view.tsx`, `components/plugin-chrome.tsx`, `components/plugins.tsx`, `src/server/plugins.ts`, `src/server/plugin-host.ts`, `src/server/plugin-transport.ts`, `src/core/plugins.ts`, `plugins/drawing-pad/`, `components/plugin-settings-rows.tsx`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Drawing Pad in its nav (`settings-nav-plugin:drawing-pad`).
  2. Fill Dark mode ink color and Light mode ink color (six-digit hex, like `#facc15`) and Image scale, pressing Enter after each (Esc only blurs a field).
  3. Close Settings (`settings-close`), open it again and press Drawing Pad (`settings-nav-plugin:drawing-pad`).
  4. Open a session with an open question, press Draw and, with the pen, click the sheet (`click canvas.drawing-pad-ink`); the dot counts as a stroke.
- Done when: the values are kept; the pen uses the new colour
