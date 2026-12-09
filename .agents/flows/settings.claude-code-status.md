## settings.claude-code-status: Check the Claude Code CLI

- Starts as: paired, empty
- Surface: Settings → Providers
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `components/settings/claude-code-status.tsx`, `app/api/claude-code/`, `src/server/claude-code.ts`, `src/server/claude-code-config.ts`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Providers in its nav (`settings-nav-keys`).
  2. Under External CLI, turn Claude Code on.
  3. Press Check again.
  4. Close Settings (Esc), open it again and press Providers (`settings-nav-keys`).
- Done when: a status line ("Version x · meets minimum", or "Not found"); the toggle is kept after reopening
