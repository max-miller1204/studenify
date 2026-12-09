## graph.import-files: Import a note file

- Starts as: paired, empty; a scenario with `submit_findings` and `submit_review` rules
- Surface: `/`
- Reader: browser
- Code folders: `app/page.tsx`, `components/home.tsx`, `components/graph-view.tsx`, `components/graph-canvas.ts`, `components/chain-table.tsx`, `app/api/graph/`, `src/server/graph.ts`, `src/store/graph.ts`, `src/core/graph.ts`, `src/core/chains.ts`, `src/agent/subagents/`, `src/agent/documents/`, `components/notes-import.tsx`, `components/notes-import-queue.ts`, `components/extraction-coverage.tsx`, `src/core/coverage.ts`
- Steps:
  1. Open `/` and press Extract files… (`import-notes`).
  2. Press Files, or (act.mjs cannot use the native picker) upload a markdown note into `input[type="file"][accept]` (the Files input; Folder's has no accept).
  3. When it finishes, press Chains (`open-chain-table`).
- Done when: "Extracting…", then nodes in the graph and under `data/graph/`; the note listed as a source in Chains
