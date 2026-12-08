## settings.prompt-override: Override the Teacher's system prompt

- Starts as: paired, empty
- Surface: Settings → Agent
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `components/settings/prompt-segment-dialog.tsx`, `components/settings/prompt-segment-row.tsx`, `components/settings/prompt-text.tsx`, `src/agent/prompt-segments.ts`, `src/store/prompt-overrides.ts`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Agent in its nav (`settings-nav-agent`).
  2. Under System prompts, press + Add override on Teacher, edit the text and press Save and activate.
  3. Turn "Use your override" off, then on.
  4. Close Settings, open `/chat/new` and send a goal that holds `zz-e2e` and is a goal text not used before in this instance.
  5. Open Settings → Agent again and press Delete override.
- Done when: the override shows active; the next turn's system prompt in the model log carries it; Delete restores the default
