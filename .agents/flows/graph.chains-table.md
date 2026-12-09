## graph.chains-table: Search and sort the chains table

- Starts as: paired, with data (sessions)
- Surface: `/`
- Reader: browser
- Code folders: `app/page.tsx`, `components/home.tsx`, `components/graph-view.tsx`, `components/graph-canvas.ts`, `components/chain-table.tsx`, `components/source-folder-tree.tsx`, `components/tree-presentation.tsx`, `components/chain-navigation.ts`, `app/api/graph/`, `src/server/graph.ts`, `src/store/graph.ts`, `src/core/graph.ts`, `src/core/chains.ts`, `src/core/source-organization.ts`, `src/server/source-organization.ts`
- Steps:
  1. Open `/` and press Chains (`open-chain-table`).
  2. Type in its search (`chain-table-search`, "Search nodes").
  3. Sort by Name, Props and Created (`sort-name`, `sort-props`, `sort-created`).
  4. With the search still typed, press Collapse on a matching source (`role=button[name="Collapse source <title>"]`): its chain rows hide and its button then reads `Expand source <title>`; press Expand (`role=button[name="Expand source <title>"]`) and its chain rows show again.
  5. Press Close chains (`chain-table-close`; a bare "Close" also matches "Close sidebar").
- Done when: each session is a source with its proposition count; search and sort reorder; a source's button names what it does (Expand while shut, Collapse while open); Close chains returns to the graph
