## settings.keyboard: Rebind a shortcut

- Starts as: paired, empty
- Surface: Settings → Keyboard
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `components/settings/keyboard-section.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`, `components/sidebar.tsx`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Keyboard in its nav (`settings-nav-keyboard`).
  2. Rebind New session to a new key, close Settings and press that key.
  3. Press `?` to open the cheat sheet.
  4. Open Settings → Keyboard again and press Reset all.
- Done when: the new key works and shows in the cheat sheet; Reset all restores the default
