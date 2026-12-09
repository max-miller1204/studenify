## graph.delete-source: Delete a source

- Starts as: paired, with data
- Surface: `/`
- Reader: browser
- Code folders: `app/page.tsx`, `components/home.tsx`, `components/graph-view.tsx`, `components/graph-canvas.ts`, `components/chain-table.tsx`, `app/api/graph/`, `src/server/graph.ts`, `src/store/graph.ts`, `src/core/graph.ts`, `src/core/chains.ts`, `components/delete-source-dialog.tsx`, `src/server/source-deletion.ts`
- Steps:
  1. Open `/` and press Chains (`open-chain-table`).
  2. Tick a session source (`role=checkbox[name="Select source <title>"]`) and press Delete (`chain-delete`).
  3. In "Delete sources", tick or leave "Also delete the N selected session(s)" (`delete-source-sessions`) and press Delete (`source-delete-confirm`).
- Done when: the source is gone; with its sessions ticked, their sidebar rows and records are gone too
