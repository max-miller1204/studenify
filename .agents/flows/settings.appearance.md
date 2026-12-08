## settings.appearance: Change the theme, font size and width

- Starts as: paired, empty
- Surface: Settings → Appearance
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `components/settings/appearance-section.tsx`, `components/settings/appearance.tsx`, `components/settings/theme-cards.tsx`, `app/api/themes/`, `src/store/themes.ts`, `src/core/themes.ts`, `src/server/theme-boot.ts`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Appearance in its nav (`settings-nav-appearance`).
  2. Pick a theme.
  3. Import a JSON theme file, then remove it.
  4. Change the font size and the transcript width.
  5. Reload the page.
- Done when: colours and type change at once and after reload; the imported theme is listed, then gone
