## graph.import-folder: Import a folder of notes

- Starts as: paired, empty; a scenario with `submit_findings` and `submit_review` rules
- Surface: `/`
- Reader: browser
- Code folders: `app/page.tsx`, `components/home.tsx`, `components/graph-view.tsx`, `components/graph-canvas.ts`, `components/chain-table.tsx`, `app/api/graph/`, `src/server/graph.ts`, `src/store/graph.ts`, `src/core/graph.ts`, `src/core/chains.ts`, `src/agent/subagents/`, `src/agent/documents/`, `components/notes-import.tsx`, `components/notes-import-queue.ts`, `components/extraction-coverage.tsx`, `src/core/coverage.ts`, `components/notes-import-folder.ts`, `lib/notes-import-estimate.ts`
- Steps:
  1. Open `/` and press Extract files… (`import-notes`).
  2. Press Folder and pick a folder (a directory picker: act.mjs `upload` sends one regular file, not a directory, so this flow stays blocked for the verifier).
  3. Read the review dialog (`folder-review-dialog`, "Extract <folder>?").
  4. Press Extract (`folder-review-confirm`), or Cancel (`folder-review-cancel`).
- Done when: the review lists the contents, skipped files and the cost estimate; Extract extracts them
