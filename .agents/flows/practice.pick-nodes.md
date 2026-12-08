## practice.pick-nodes: Practise picked graph nodes

- Starts as: paired, with data (graph nodes)
- Surface: `/chat/new?mode=practice`
- Reader: browser
- Code folders: `app/page.tsx`, `components/home.tsx`, `components/graph-view.tsx`, `components/graph-canvas.ts`, `components/chain-table.tsx`, `app/api/graph/`, `src/server/graph.ts`, `src/store/graph.ts`, `src/core/graph.ts`, `src/core/chains.ts`, `components/new-session.tsx`, `components/graph-context-card.tsx`
- Steps:
  1. Open `/chat/new?mode=practice` (Practice mode).
  2. Press Pick nodes.
  3. Tick some propositions and press Done.
  4. Send.
- Done when: the new session shows a graph context card with the picked nodes
