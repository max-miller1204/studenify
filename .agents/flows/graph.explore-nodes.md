## graph.explore-nodes: Explore graph nodes

- Starts as: paired, with data (graph nodes)
- Surface: `/`
- Reader: browser
- Code folders: `app/page.tsx`, `components/home.tsx`, `components/graph-view.tsx`, `components/graph-canvas.ts`, `components/chain-table.tsx`, `app/api/graph/`, `src/server/graph.ts`, `src/store/graph.ts`, `src/core/graph.ts`, `src/core/chains.ts`, `components/graph-folder-filter.tsx`, `components/session-navigation.tsx`, `components/pan-zoom.ts`, `src/server/commit-positions.ts`
- Steps:
  1. Open `/` and click a node.
  2. Follow the node card's session link.
  3. Back on `/`, search nodes.
  4. Use the folder filter, the display settings and the costs panel.
- Done when: the node card with its statement and links; the link opens the chat at that message; filters dim the rest
