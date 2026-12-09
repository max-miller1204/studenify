## settings.open: Open Settings and step through its panes

- Starts as: paired, empty
- Surface: the Settings dialog (`settings-dialog`)
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `components/settings/`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,).
  2. Press each item in the nav in turn: `settings-nav-keys` (Providers; the id is historical), `settings-nav-agent`, `settings-nav-appearance`, `settings-nav-graph`, `settings-nav-keyboard`, `settings-nav-general`, `settings-nav-devices`, `settings-nav-core-plugins`, `settings-nav-plugins` (Community plugins), and `settings-nav-plugin:<id>` for each enabled plugin.
  3. Press Esc.
- Done when: the nav lists Providers, Agent, Appearance, Graph, Keyboard, General, Devices, Core plugins and Community plugins, plus one item per enabled plugin; each opens its pane; Esc closes the dialog
