## settings.devices-revoke: Revoke other devices

- Starts as: paired, empty; two other clients paired through `/oauth/token` in Setup
- Surface: Settings → Devices
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `components/settings/devices-section.tsx`, `app/api/auth/`, `src/server/auth-routes.ts`, `src/server/auth.ts`, `selfhost/src/auth-store.ts`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Devices in its nav (`settings-nav-devices`).
  2. Press Revoke on one of the other devices (`testid=revoke`; `role=button[name="Revoke"]` would hit Revoke all others first). This device's row has no Revoke.
  3. Press Revoke all others (`revoke-others`).
- Done when: both other devices leave the list and both their bearers get 401; this browser stays signed in
