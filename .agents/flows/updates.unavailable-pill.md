## updates.unavailable-pill: Hover the unavailable update pill

- Starts as: paired, empty
- Surface: the sidebar footer
- Reader: browser
- Code folders: `components/sidebar-update-pill.tsx`, `components/sidebar-update-capsule.tsx`, `components/sidebar-keyboard.ts`, `app/api/updates/`, `src/server/self-update.ts`
- Steps:
  1. Hover the round button at the end of the sidebar footer's Settings row (`update-pill`).
- Done when: a disabled pill whose tooltip (`update-pill-tooltip`) reads "Updates unavailable" over "Automatic updates are not available in this build." (two lines, no colon; the colon is only in the pill's accessible name)
