## graph.extract-session: Extract a session into the graph

- Starts as: paired, with data; a scenario with extraction rules
- Surface: the session's row menu in the sidebar, then `/`
- Reader: browser
- Code folders: `src/agent/subagents/`, `src/agent/documents/`, `components/notes-import.tsx`, `components/notes-import-queue.ts`, `components/extraction-coverage.tsx`, `components/sidebar.tsx`, `components/sidebar-keyboard.ts`, `src/core/coverage.ts`, `app/api/graph/`
- Steps:
  1. Open a session at `/chat/<id>`.
  2. Click the session's row in the sidebar (`[data-testid="session-rows"] [data-session-id="<id>"]`) so it has focus, press Shift+F10 (act.mjs has no right-click) and press Extract (`ctx-extract`).
  3. Wait in the row menu until it shows "extracting…" (`ctx-coverage-running`), then "fully extracted"; reopen the menu the same way to read it again if it closed.
  4. Open `/`.
- Done when: the row menu shows "fully extracted" and Extract is off; the session's propositions are in the graph on Home
