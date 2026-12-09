## settings.core-plugins: Enable and disable the core plugins

- Starts as: paired, empty
- Surface: Settings → Core plugins
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `app/plugins/`, `app/api/plugins/`, `components/plugin-manager.ts`, `components/plugin-view.tsx`, `components/plugin-chrome.tsx`, `components/plugins.tsx`, `src/server/plugins.ts`, `src/server/plugin-host.ts`, `src/server/plugin-transport.ts`, `src/core/plugins.ts`, `components/settings/plugins-section.tsx`, `components/settings/plugin-settings-page.tsx`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Core plugins in its nav (`settings-nav-core-plugins`).
  2. Enable each core plugin and open its page from the nav (`settings-nav-plugin:<id>`).
  3. Close Settings (`settings-close`), open `/chat/new`, fill `[data-testid="composer"] >> role=textbox` with a goal that holds `zz-e2e` and is a goal text not used before in this instance, press Enter and wait for `/chat/chat_` in the URL; read the session's top bar for Draw.
  4. Open Settings → Core plugins again and disable Flashcards.
  5. Open `/plugins/flashcards/library`.
- Done when: each shows Enabled with its own nav item, Flashcards appears in the sidebar and Draw in the session's top bar; once disabled, `/plugins/flashcards/library` says "This plugin is disabled."
