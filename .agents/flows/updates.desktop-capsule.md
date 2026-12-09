## updates.desktop-capsule: Run Update everything in the desktop app

- Starts as: paired, with data; the desktop app, in two separate starting states: a run that reaches its restart countdown (for Later), and a run whose server update fails (for Retry)
- Surface: the sidebar footer
- Reader: browser
- Code folders: `components/sidebar-update-pill.tsx`, `components/sidebar-update-capsule.tsx`, `components/sidebar-keyboard.ts`, `app/api/updates/`, `src/server/self-update.ts`, `components/update-everything-logic.ts`
- Steps:
  1. Press the pill (`update-pill`), which reads "Update this app and 1 server" (or "Update 1 server"); "Update everything" is only the details popover's accessible name.
  2. Open the capsule's details (`update-capsule-button`).
  3. In the countdown run, while the capsule reads "Restart in <n>s", press Later.
  4. In the failed run, while the capsule reads "<server> failed", press Retry.
  5. Tab through the footer and the capsule.
  6. Click the pill, then press Enter on an open question.
- Done when: the capsule shows the run's status; Later in the countdown run and Retry in the failed run each reach the bridge; focus stays in the footer, and Enter answers the question, not the pill
