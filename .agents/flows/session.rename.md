## session.rename: Rename a session from the top bar

- Starts as: paired, with data
- Surface: `/chat/<id>`
- Reader: browser
- Code folders: `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`, `components/sidebar.tsx`, `components/sidebar-folders.tsx`, `src/core/session-folders.ts`, `src/server/source-organization.ts`, `src/store/source-organization.ts`, `app/api/graph/sources/`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open a session at `/chat/<id>`.
  2. Click the title in the top bar (or press F2).
  3. Type a new name and press Enter.
  4. Reload the page.
- Done when: the new title in the top bar and the sidebar row, kept after reload; the record's title changed
