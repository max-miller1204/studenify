## settings.claude-code-status: Check the Claude Code CLI

- Starts as: paired, empty
- Surface: Settings → Providers
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `components/settings/claude-code-status.tsx`, `app/api/claude-code/`, `src/server/claude-code.ts`, `src/server/claude-code-config.ts`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Providers (`settings-nav-keys`; the Providers item, its id is historical).
  2. Under External CLI, turn Claude Code on: `role=switch[name="Claude Code"]` (`toggle-claude-code`), disabled until settings load.
  3. Wait for the status line to leave "Checking…", then press Check again (`claude-code-check-again`).
  4. Close Settings (Esc, or `settings-close`), open it again and press Providers (`settings-nav-keys`).
  5. Turn Claude Code off again, so later flows start with it off.
- Done when: the status line shows one of "Not found", "Version x · meets minimum", "Version x · update required" or "Version could not be checked" (the container may have a real `claude` CLI, so any of them passes; a "Checking…" before it may be too brief to see); the switch is still on after reopening
