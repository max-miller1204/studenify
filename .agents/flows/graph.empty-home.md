## graph.empty-home: Open an empty Home

- Starts as: paired, empty; a teaching session from teach.json does not spoil it, since it adds no graph nodes (extraction starts only past 4096 uncovered tokens, `src/server/turn-service.ts`, `src/core/settings.ts`)
- Surface: `/`
- Reader: browser
- Code folders: `app/page.tsx`, `components/home.tsx`, `components/graph-view.tsx`, `components/graph-canvas.ts`, `components/chain-table.tsx`, `app/api/graph/`, `src/server/graph.ts`, `src/store/graph.ts`, `src/core/graph.ts`, `src/core/chains.ts`, `components/notes-import.tsx`
- Steps:
  1. Open `/`.
  2. Press Chains (`open-chain-table`), then Close chains (`chain-table-close`).
  3. Press Extract files… (`import-notes`).
- Done when: "Knowledge graph", "Nothing mapped yet. Start a session to begin learning."; Chains reads "0 chains · 0 nodes"; Extract files… offers Files and Folder
