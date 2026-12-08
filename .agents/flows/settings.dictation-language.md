## settings.dictation-language: Pick the dictation language

- Starts as: paired, empty
- Surface: Settings → Providers
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `components/dictation-language.tsx`, `components/dictation-preference.ts`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Providers in its nav (`settings-nav-keys`).
  2. Under Dictation, open Language and pick one.
  3. Close Settings (Esc), open it again and press Providers (`settings-nav-keys`).
- Done when: the language is kept after reopening
