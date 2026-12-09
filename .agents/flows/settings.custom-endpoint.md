## settings.custom-endpoint: Edit, disconnect and reconnect the custom endpoint

- Starts as: paired, empty
- Surface: Settings → Providers
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `components/settings/keys-section.tsx`, `app/api/custom-provider/`, `src/server/custom-provider.ts`, `src/server/custom-provider-http.ts`, `src/server/custom-provider-body.ts`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Providers in its nav (`settings-nav-keys`; the Providers item, its id is historical).
  2. Open Custom endpoint (`custom-endpoint-row-btn`), change a model limit (`custom-pin-context-<model>` or `custom-pin-maxtokens-<model>`) and press Save limits (`custom-pins-save`).
  3. Press Disconnect (`custom-delete`); the Custom endpoint row is gone.
  4. Reconnect: press + Add a provider (`add-provider`), pick Custom endpoint (`provider-option-custom`), fill the base URL (`custom-baseurl-input`) with the fake model's URL (`fakeModel` in the instance's state.json), keep authentication Keyless (`custom-auth-mode`) and press Connect (`custom-save`).
  5. Close Settings (`settings-close`), open `/chat/new`, fill `[data-testid="composer"] >> role=textbox` with a goal that holds `zz-e2e` and is a goal text not used before in this instance, and press Enter.
- Done when: the row reads as it did before Disconnect ("<url> · <n> models · keyless", <n> the fake model's model count) and `/chat/new` still answers
