## rich-code-blocks.settings: Turn on SMILES, ABC and TikZ

- Starts as: paired, empty; Rich code blocks turned on in Settings → Core plugins
- Surface: Settings → Rich code blocks
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `app/plugins/`, `app/api/plugins/`, `components/plugin-manager.ts`, `components/plugin-view.tsx`, `components/plugin-chrome.tsx`, `components/plugins.tsx`, `src/server/plugins.ts`, `src/server/plugin-host.ts`, `src/server/plugin-transport.ts`, `src/core/plugins.ts`, `plugins/rich-code-blocks/`, `components/plugin-settings-rows.tsx`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Rich code blocks in its nav (`settings-nav-plugin:rich-code-blocks`).
  2. Turn on the switches Chemical structures, Musical notation and Technical diagrams (`role=switch[name="Chemical structures"]` and so on).
  3. Close Settings (`settings-close`), open it again and press Rich code blocks (`settings-nav-plugin:rich-code-blocks`).
- Done when: the toggles are kept after reopening
