## updates.self-host-offer: Install an offered update

- Starts as: paired, empty; a self-hosted server whose update feed offers a newer release
- Surface: the sidebar footer and Settings → General
- Reader: browser
- Code folders: `components/sidebar-update-pill.tsx`, `components/sidebar-update-capsule.tsx`, `components/sidebar-keyboard.ts`, `app/api/updates/`, `src/server/self-update.ts`, `components/install-update-dialog.tsx`, `components/update-toasts.tsx`, `components/update-tooltips.ts`, `components/settings/update-settings.tsx`, `components/whats-new-dialog.tsx`, `components/whats-new-hold.ts`, `selfhost/src/`
- Steps:
  1. Read the update pill's offer.
  2. Press Download.
  3. Press Install and confirm.
  4. Wait for the page to reload by itself into the new version; press Reload only if it is still offered.
  5. Close What's new, which opens by itself on the new build, then open Settings → General and read the same states there.
- Done when: the pill offers the version, shows the download, installs, and the page reloads by itself into the new version, where What's new opens; Settings → General shows `update-problem` when the feed refuses an update and `update-feed-warning` when it is stale
