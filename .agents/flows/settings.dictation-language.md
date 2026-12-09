## settings.dictation-language: Pick the dictation language

- Starts as: paired, empty
- Surface: Settings → Providers
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `components/dictation-language.tsx`, `components/dictation-preference.ts`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Providers in its nav (`settings-nav-keys`; the Providers item, its id is historical).
  2. Under Dictation, open Language (`dictation-language`) and pick one in its menu (`dictation-language-menu`).
  3. Close Settings (`settings-close`), open it again and press Providers (`settings-nav-keys`).
- Done when: the language is kept after reopening
