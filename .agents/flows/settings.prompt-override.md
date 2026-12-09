## settings.prompt-override: Override the Prober's system prompt

- Starts as: paired, empty
- Surface: Settings → Agent
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `components/settings/agent-section.tsx`, `components/settings/prompt-segment-dialog.tsx`, `components/settings/prompt-segment-row.tsx`, `components/settings/prompt-text.tsx`, `src/agent/prompt-segments.ts`, `src/agent/teacher-agent.ts`, `src/agent/prompts/`, `src/server/chat-handler.ts`, `src/store/prompt-overrides.ts`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Agent in its nav (`settings-nav-agent`).
  2. Under System prompts, press + Add override on the Prober's Probe doctrine row (`prompt-segment-prober/10-probe-doctrine.md`), add a marker text and press Save and activate.
  3. Turn "Use your override" off, then on.
  4. Close Settings, open `/chat/new` and send a goal that holds `zz-e2e` and is a goal text not used before in this instance (a new session's turns run on the Prober until it hands off with `probe_done`).
  5. Open Settings → Agent again, press Edit override on that row and press Delete override.
- Done when: the override shows active; that turn's request in the model log carries the marker text in its system prompt; Delete override restores the default (the row offers + Add override again)
