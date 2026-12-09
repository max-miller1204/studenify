## settings.general-version: Read the version and update settings

- Starts as: paired, empty
- Surface: Settings → General
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `components/settings/update-settings.tsx`, `app/api/updates/`, `src/server/self-update.ts`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press General in its nav (`settings-nav-general`).
- Done when: "Version <the package.json version>", "Automatic updates are not available in this build.", Check for Updates disabled, a Release notes link
