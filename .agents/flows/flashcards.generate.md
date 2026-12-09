## flashcards.generate: Generate flashcards

- Starts as: paired, with data (graph nodes); Flashcards turned on in Settings → Core plugins; a scenario with a `submit_result` rule for the generator
- Surface: `/plugins/flashcards/library`
- Reader: browser
- Code folders: `app/plugins/`, `app/api/plugins/`, `components/plugin-manager.ts`, `components/plugin-view.tsx`, `components/plugin-chrome.tsx`, `components/plugins.tsx`, `src/server/plugins.ts`, `src/server/plugin-host.ts`, `src/server/plugin-transport.ts`, `src/core/plugins.ts`, `plugins/flashcards/`, `components/plugin-knowledge-picker.tsx`, `src/server/plugin-background-tools.ts`
- Steps:
  1. Press Flashcards in the sidebar.
  2. Press Pick nodes, pick some, press Done (`chain-practice-done`), then press Generate; or `upload` a file into `label=Choose a file for flashcards` (Generate from file… opens a native picker).
  3. In the "Generate flashcards" confirmation, press Start.
  4. Wait for the generation job.
- Done when: the generation job finishes and the cues are listed
