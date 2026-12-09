## settings.custom-endpoint: Edit, disconnect and reconnect the custom endpoint

- Starts as: paired, empty
- Surface: Settings → Providers
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `components/settings/keys-section.tsx`, `app/api/custom-provider/`, `src/server/custom-provider.ts`, `src/server/custom-provider-http.ts`, `src/server/custom-provider-body.ts`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Providers in its nav (`settings-nav-keys`).
  2. Open Custom endpoint, change a model limit and press Save limits.
  3. Press Disconnect.
  4. Connect again with the fake model's URL (`fakeModel` in the instance's state.json), keyless.
  5. Close Settings, open `/chat/new` and send a goal that holds `zz-e2e` and is a goal text not used before in this instance.
- Done when: the row reads as it did before Disconnect ("<url> · <n> models · keyless", <n> the fake model's model count) and `/chat/new` still answers
