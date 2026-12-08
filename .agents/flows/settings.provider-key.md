## settings.provider-key: Add and delete a provider key

- Starts as: paired, empty
- Surface: Settings → Providers
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `components/settings/keys-section.tsx`, `app/api/keys/`, `src/server/keys.ts`, `src/core/auth-keys.ts`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Providers in its nav (`settings-nav-keys`).
  2. Press + Add a provider, pick one, paste a dummy key and press Save; leave Refresh model catalog alone while a key is saved, since it would call that provider.
  3. Press Delete on that key.
  4. Do the same for a Search key and for the Deepgram key under Dictation.
- Done when: each row shows "…tail · N chars" after Save, then "not set" after Delete
