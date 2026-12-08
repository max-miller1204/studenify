## updates.desktop-capsule: Run Update everything in the desktop app

- Starts as: paired, with data; the desktop app
- Surface: the sidebar footer
- Reader: browser
- Code folders: `components/sidebar-update-pill.tsx`, `components/sidebar-update-capsule.tsx`, `components/sidebar-keyboard.ts`, `app/api/updates/`, `src/server/self-update.ts`, `components/update-everything-logic.ts`
- Steps:
  1. Press Update everything on the pill.
  2. Open the capsule's details (`update-capsule-button`).
  3. Press Later, then Retry.
  4. Tab through the footer and the capsule.
  5. Click the pill, then press Enter on an open question.
- Done when: the capsule shows the run's status, Later and Retry reach the bridge, focus stays in the footer, and Enter answers the question, not the pill
