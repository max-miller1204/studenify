## settings.devices-create-link: Create a pairing link

- Starts as: paired, empty
- Surface: Settings → Devices
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `components/settings/devices-section.tsx`, `app/api/auth/`, `src/server/auth-routes.ts`, `selfhost/src/auth-store.ts`, `selfhost/src/qr.ts`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Devices in its nav (`settings-nav-devices`).
  2. Press Create pairing link (`pair-open`), fill a label (`pair-label`) and press Create link (`pair-create`).
  3. Read the countdown (`pair-countdown`) and the device list as text; by hand (act.mjs has no mask) take no screenshot while the panel is open. Only a runner that can mask may capture the open panel, with `pair-url`, `pair-code-display` and the QR in `pair-link-panel` masked.
  4. Press the panel's Close (`[data-testid="pair-link-panel"] >> role=button[name="Close"]`; a bare "Close" hits Close settings first), then take the screenshot.
- Done when: the countdown runs while the panel is open; after Close the device list is as before
