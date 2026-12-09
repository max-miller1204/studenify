## practice.pick-nodes: Practise picked graph nodes

- Starts as: paired, with data (graph nodes)
- Surface: `/chat/new?mode=practice`
- Reader: browser
- Code folders: `app/page.tsx`, `components/home.tsx`, `components/graph-view.tsx`, `components/graph-canvas.ts`, `components/chain-table.tsx`, `app/api/graph/`, `src/server/graph.ts`, `src/store/graph.ts`, `src/core/graph.ts`, `src/core/chains.ts`, `components/new-session.tsx`, `components/graph-context-card.tsx`, `components/composer-actions.tsx`, `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`
- Steps:
  1. Open `/chat/new?mode=practice` (Practice mode).
  2. Press Pick nodes.
  3. Tick some propositions and press Done.
  4. Type a practice goal in `[data-testid="composer"] >> role=textbox`, a text not used before in this instance (picking nodes leaves the composer empty, and Send stays off while it is blank).
  5. Send.
- Done when: the new session shows a graph context card with the picked nodes
