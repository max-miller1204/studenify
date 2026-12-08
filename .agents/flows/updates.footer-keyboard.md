## updates.footer-keyboard: Tab through the sidebar footer

- Starts as: paired, with data
- Surface: the sidebar footer
- Reader: browser
- Code folders: `components/sidebar-update-pill.tsx`, `components/sidebar-update-capsule.tsx`, `components/sidebar-keyboard.ts`, `app/api/updates/`, `src/server/self-update.ts`, `components/sidebar.tsx`, `components/sidebar-folders.tsx`, `src/core/session-folders.ts`, `src/server/source-organization.ts`, `src/store/source-organization.ts`, `app/api/graph/sources/`, `components/keyboard-shortcuts.tsx`
- Steps:
  1. Focus Search sessions (`session-search`).
  2. Press Tab until focus passes a session row, Settings (`settings-entry`) and the update pill (`update-pill`).
  3. Shift+Tab back to Settings and press Enter.
- Done when: focus goes search → session row → Settings → update pill; Enter on Settings opens the dialog (`settings-dialog`)
