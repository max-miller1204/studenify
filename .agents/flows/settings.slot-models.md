## settings.slot-models: Set the Strong, Cheap and Vision models

- Starts as: paired, empty
- Surface: Settings → Agent
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `components/settings/agent-section.tsx`, `components/settings/model-menu.tsx`, `components/model-catalog.ts`, `components/stats-bar.tsx`, `app/api/models/`, `src/server/model-catalog.ts`, `src/server/remote-model-catalog.ts`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Agent in its nav (`settings-nav-agent`).
  2. Set the Strong, Cheap and Vision models and their thinking levels.
  3. Press Refresh model catalog.
  4. Close Settings and open `/chat/new`.
- Done when: the new Strong model shows in the stats bar (`stats-model`) on `/chat/new`; the refresh says no configured provider supports it
