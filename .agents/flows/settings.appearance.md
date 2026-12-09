## settings.appearance: Change the theme, font size and width

- Starts as: paired, empty; a theme file written in Setup, `{"name": "zz-e2e theme", "mode": "dark", "colors": {...}}` with every key of `THEME_COLOR_KEYS` in `src/core/themes.ts` as a #hex colour, so it imports as `zz-e2e-theme`; an instance of its own (it changes settings and puts none back)
- Surface: Settings → Appearance
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `components/settings/appearance-section.tsx`, `components/settings/appearance.tsx`, `components/settings/theme-cards.tsx`, `app/api/themes/`, `src/store/themes.ts`, `src/core/themes.ts`, `src/server/theme-boot.ts`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Appearance in its nav (`settings-nav-appearance`).
  2. Pick a theme (`theme-card-<id>`).
  3. Import the theme file with Import JSON (its file input is `theme-import-file`), then press its Remove (`theme-remove-zz-e2e-theme`). The id is the name with accents stripped, lowercased, each run of other characters a hyphen, cut to 64 characters and trimmed of hyphens (`themeIdFromName`), with `-2`, `-3` and so on added when that id is taken (`app/api/themes/route.ts`).
  4. Change the Reading font size (`input-prose-size`, then Enter) and the transcript width (`input-transcript-width`).
  5. Reload the page.
- Done when: colours and type change at once and after reload; the imported theme is listed, then gone
