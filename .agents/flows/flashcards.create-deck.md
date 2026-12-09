## flashcards.create-deck: Create a deck

- Starts as: paired, empty; Flashcards turned on in Settings → Core plugins
- Surface: `/plugins/flashcards/library`
- Reader: browser
- Code folders: `app/plugins/`, `app/api/plugins/`, `components/plugin-manager.ts`, `components/plugin-view.tsx`, `components/plugin-chrome.tsx`, `components/plugins.tsx`, `src/server/plugins.ts`, `src/server/plugin-host.ts`, `src/server/plugin-transport.ts`, `src/core/plugins.ts`, `plugins/flashcards/`
- Steps:
  1. Press Flashcards in the sidebar.
  2. Press Create deck, name it and press Create.
  3. Open Deck settings.
  4. Search the library.
  5. Reload the page.
- Done when: the deck row with 0 propositions, kept after reload
