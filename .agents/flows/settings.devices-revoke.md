## settings.devices-revoke: Revoke other devices

- Starts as: paired, empty; a second client paired through `/oauth/token` in Setup
- Surface: Settings → Devices
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `components/settings/devices-section.tsx`, `app/api/auth/`, `src/server/auth-routes.ts`, `src/server/auth.ts`, `selfhost/src/auth-store.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Devices in its nav (`settings-nav-devices`).
  2. Press Revoke on the other device.
  3. Press Revoke all others.
- Done when: the other device leaves the list and its bearer gets 401; this browser stays signed in
