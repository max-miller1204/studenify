## settings.keyboard: Rebind a shortcut

- Starts as: paired, empty
- Surface: Settings → Keyboard
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `components/settings/keyboard-section.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`, `components/sidebar.tsx`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Keyboard in its nav (`settings-nav-keyboard`).
  2. In the New session row (`kbd-row-new-session`) press Rebind (`kbd-rebind-new-session`; not `new-session`, the sidebar's Teaching button). The row shows "Press keys…"; press a chord with Ctrl or Alt (say Alt+N: a bare key is ignored in a text box). Close Settings (`settings-close`) and, on Home, press that chord.
  3. Click the sidebar's "Sessions" label (`text="Sessions"`) to move focus out of the composer (`?` is ignored in a text box, and Esc does not blur it), then press `?` to open the cheat sheet (`cheat-sheet`, heading "Keyboard shortcuts"). Close it with Esc.
  4. Open Settings → Keyboard again and press "Reset all to defaults" (`kbd-reset-all`). This also clears the keymap the browser keeps (`lh:keymap`), which would leak into later flows.
- Done when: the new chord moves the page to `/chat/new` and shows in the cheat sheet; after "Reset all to defaults" the New session row shows Ctrl+N again
