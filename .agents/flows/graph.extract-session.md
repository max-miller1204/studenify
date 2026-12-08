## graph.extract-session: Extract a session into the graph

- Starts as: paired, with data; a scenario with extraction rules
- Surface: `/chat/<id>`, then `/`
- Reader: browser
- Code folders: `src/agent/subagents/`, `src/agent/documents/`, `components/notes-import.tsx`, `components/notes-import-queue.ts`, `components/extraction-coverage.tsx`, `src/core/coverage.ts`, `app/api/graph/`
- Steps:
  1. Open a session at `/chat/<id>`.
  2. Press the coverage ring (or the session row's menu, Extract).
  3. Open `/`.
- Done when: the ring shows progress, then "fully extracted"; the session's propositions are in the graph
