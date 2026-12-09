## session.mermaid-and-code: Read a diagram and a code block

- Starts as: paired, empty; a scenario whose tutor replies with a mermaid diagram and a code fence
- Surface: `/chat/<id>`
- Reader: browser
- Code folders: `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`, `components/md-blocks.tsx`, `components/mermaid-render.ts`, `components/mermaid-error.tsx`
- Steps:
  1. Open `/chat/new`.
  2. Type a goal in the composer (`composer`) that holds `zz-e2e` and is a goal text not used before in this instance (the fake model fires each `times: 1` scenario rule once per goal text), then press Enter.
  3. Expand the diagram to full screen.
  4. Press copy on the code block.
- Done when: the diagram draws and opens full screen; copy confirms
