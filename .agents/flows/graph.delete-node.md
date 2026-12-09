## graph.delete-node: Delete a graph node

- Starts as: paired, with data (graph nodes)
- Surface: `/`
- Reader: browser
- Code folders: `app/page.tsx`, `components/home.tsx`, `components/graph-view.tsx`, `components/graph-canvas.ts`, `components/chain-table.tsx`, `app/api/graph/`, `src/server/graph.ts`, `src/store/graph.ts`, `src/core/graph.ts`, `src/core/chains.ts`, `components/delete-node-dialog.tsx`, `src/core/graph-deletion.ts`
- Steps:
  1. Open `/` and right-click a node (nodes are drawn on a canvas: act.mjs has no right-click or positioned click, so this flow stays blocked for the verifier).
  2. Press Delete (`ctx-node-delete`) and confirm (`node-delete-confirm`).
- Done when: the node is gone from the graph and from `data/graph/`
