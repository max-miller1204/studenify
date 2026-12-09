## graph.chains-table: Search and sort the chains table

- Starts as: paired, with data (sessions)
- Surface: `/`
- Reader: browser
- Code folders: `app/page.tsx`, `components/home.tsx`, `components/graph-view.tsx`, `components/graph-canvas.ts`, `components/chain-table.tsx`, `app/api/graph/`, `src/server/graph.ts`, `src/store/graph.ts`, `src/core/graph.ts`, `src/core/chains.ts`, `src/core/source-organization.ts`, `src/server/source-organization.ts`
- Steps:
  1. Open `/` and press Chains (`open-chain-table`).
  2. Type in its search.
  3. Sort by Name, Props and Created.
  4. Expand a source.
  5. Press Close.
- Done when: each session is a source with its proposition count; search and sort reorder; Close returns to the graph
