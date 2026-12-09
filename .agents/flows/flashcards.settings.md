## flashcards.settings: Change the flashcards settings

- Starts as: paired, empty; Flashcards turned on in Settings → Core plugins
- Surface: Settings → Flashcards
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `app/plugins/`, `app/api/plugins/`, `components/plugin-manager.ts`, `components/plugin-view.tsx`, `components/plugin-chrome.tsx`, `components/plugins.tsx`, `src/server/plugins.ts`, `src/server/plugin-host.ts`, `src/server/plugin-transport.ts`, `src/core/plugins.ts`, `plugins/flashcards/`, `components/plugin-settings-rows.tsx`, `components/plugin-model-picker.tsx`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Flashcards in its nav (`settings-nav-plugin:flashcards`).
  2. Fill Desired retention (%), Learning steps (minutes), Relearning steps (minutes) and Day starts at (hour), pressing Enter after each (Esc only blurs a field); for the model, turn off the "Model" (Follow cheap slot) switch, then pick one.
  3. Close Settings (`settings-close`), open it again and press Flashcards (`settings-nav-plugin:flashcards`).
- Done when: the values are kept after reopening
