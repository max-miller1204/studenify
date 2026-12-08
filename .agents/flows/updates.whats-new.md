## updates.whats-new: Read What's new after an update

- Starts as: paired, with data; a self-hosted or desktop install just updated
- Surface: the sidebar footer and the What's new dialog
- Reader: browser
- Code folders: `components/sidebar-update-pill.tsx`, `components/sidebar-update-capsule.tsx`, `components/sidebar-keyboard.ts`, `app/api/updates/`, `src/server/self-update.ts`, `components/whats-new-dialog.tsx`, `components/whats-new-hold.ts`, `components/release-notes-view.tsx`, `app/api/whats-new/`
- Steps:
  1. Open What's new from the update pill.
  2. Read it.
  3. Close it.
- Done when: the dialog lists the new release's notes and is not offered again once seen
