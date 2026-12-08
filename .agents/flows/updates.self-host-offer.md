## updates.self-host-offer: Install an offered update

- Starts as: paired, empty; a self-hosted server whose update feed offers a newer release
- Surface: the sidebar footer and Settings → General
- Reader: browser
- Code folders: `components/sidebar-update-pill.tsx`, `components/sidebar-update-capsule.tsx`, `components/sidebar-keyboard.ts`, `app/api/updates/`, `src/server/self-update.ts`, `components/install-update-dialog.tsx`, `components/update-toasts.tsx`, `components/update-tooltips.ts`, `components/settings/update-settings.tsx`, `selfhost/src/`
- Steps:
  1. Read the update pill's offer.
  2. Press Download.
  3. Press Install and confirm.
  4. Press Reload.
  5. Open Settings → General and read the same states there.
- Done when: the pill offers the version, shows the download, installs, and the page reloads into the new version; Settings → General shows `update-problem` when the feed refuses an update and `update-feed-warning` when it is stale
