## rich-code-blocks.render: Read rendered SMILES, ABC and TikZ blocks

- Starts as: paired, empty; Rich code blocks turned on in Settings → Core plugins, and Chemical structures (SMILES), Musical notation (ABC) and Technical diagrams (TikZ) turned on in Settings → Rich code blocks (each starts off); a scenario whose tutor replies with `smiles`, `abc` and `tikz` code blocks
- Surface: `/chat/<id>`
- Reader: browser
- Code folders: `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`, `app/plugins/`, `app/api/plugins/`, `components/plugin-manager.ts`, `components/plugin-view.tsx`, `components/plugin-chrome.tsx`, `components/plugins.tsx`, `src/server/plugins.ts`, `src/server/plugin-host.ts`, `src/server/plugin-transport.ts`, `src/core/plugins.ts`, `plugins/rich-code-blocks/`, `components/plugin-code-block.tsx`, `components/md-blocks.tsx`
- Steps:
  1. Open `/chat/new`.
  2. Type a goal in the composer (`[data-testid="composer"] >> role=textbox`) that holds `zz-e2e` and is a goal text not used before in this instance (the fake model fires each `times: 1` scenario rule once per goal text), then press Enter.
  3. Read the tutor's reply.
- Done when: the structure, the notation and the diagram are drawn as SVG (TikZ uses bundled WASM, no TeX)
