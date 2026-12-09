## settings.provider-key: Add and delete a provider key

- Starts as: paired, empty
- Surface: Settings → Providers
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `components/settings/keys-section.tsx`, `app/api/keys/`, `src/server/keys.ts`, `src/core/auth-keys.ts`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Providers in its nav (`settings-nav-keys`; the Providers item, its id is historical).
  2. Press + Add a provider (`add-provider`), pick one (`provider-option-<id>`), fill its key field (`key-<id>-input`) with a dummy key (12 or more characters, no spaces) and press Save (`key-<id>-save`); leave Refresh model catalog alone while a key is saved, since it would call that provider.
  3. Open the saved key's row (`key-<env var lower>-row`, e.g. `key-anthropic_api_key-row`) and press Delete (`key-<env var lower>-delete`); Delete shows only inside the opened row.
  4. Do the same for a Search key and for the Deepgram key under Dictation: these are rows already (`key-tavily_api_key-row`, `key-deepgram_api_key-row`), not under + Add a provider. Shapes: Tavily starts `tvly-` and Firecrawl `fc-`, both 20 or more characters; Brave and Deepgram 20 or more; Exa and Ollama 12 or more; no spaces.
- Done when: each saved row shows "…<last 4> · <length>" (no "chars"); after Delete, the provider key's row is gone and back under + Add a provider, and the Search and Deepgram rows read "not set"
