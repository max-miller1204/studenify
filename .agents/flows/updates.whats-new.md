## updates.whats-new: Read What's new after an update

- Starts as: paired, with data; a self-hosted or desktop install just updated
- Surface: the sidebar footer and the What's new dialog
- Reader: browser
- Code folders: `components/sidebar-update-pill.tsx`, `components/sidebar-update-capsule.tsx`, `components/sidebar-keyboard.ts`, `app/api/updates/`, `src/server/self-update.ts`, `components/whats-new-dialog.tsx`, `components/whats-new-hold.ts`, `components/release-notes-view.tsx`, `app/api/whats-new/`
- Steps:
  1. Wait for the page to reload by itself onto the new build; press Reload on the update pill only if it is still offered.
  2. Read What's new (`whats-new-dialog`), which opens by itself on the new build.
  3. Close it (Got it).
  4. Reload the page.
- Done when: the dialog opens with no pill click and lists the new release's notes; it is not offered again once seen
