## settings.setup-models: Set up models from Home

- Starts as: paired, empty; on an instance of its own, since the flow disconnects the fake model
- Surface: Settings → Providers, then `/` and the setup dialog
- Reader: browser
- Code folders: `components/setup-cta.tsx`, `components/setup-dialog.tsx`, `components/settings/keys-section.tsx`, `app/api/custom-provider/`, `app/api/models/`, `app/api/settings/`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Providers in its nav (`settings-nav-keys`; the Providers item, its id is historical).
  2. Open Custom endpoint (`custom-endpoint-row-btn`), press Disconnect (`custom-delete`) and close Settings (`settings-close`).
  3. On Home (`/`), press "Add a provider key" (`setup-cta-keys`).
  4. In "Set up your models", open Provider (`setup-key-provider`) and pick Custom endpoint (`provider-option-custom`), fill the base URL (`custom-baseurl-input`) with the fake model's URL (`fakeModel` in the instance's state.json), keep Keyless and press Connect (`custom-save`).
- Done when: after Disconnect, Home shows "Add a provider key"; after Connect, the dialog closes, the button is gone and the composer's model pill names `e2e-strong`
