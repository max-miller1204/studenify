## session.cite-selection: Cite a passage of a tutor reply

- Starts as: paired, with data (a session with a tutor reply)
- Surface: `/chat/<id>`
- Reader: browser
- Code folders: `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`, `components/selection-toolbar.tsx`, `components/selection-actions.ts`, `components/citation-actions.ts`, `components/citation-chip.tsx`, `components/citation-comment-popover.tsx`, `src/core/citations.ts`
- Steps:
  1. Open the session at `/chat/<id>`.
  2. Answer the open question first: pick an option in the question dock and press Submit answer, then wait for "zz-e2e acknowledged your answer" and the composer (the dock takes the composer's place while a question is open, Starting states).
  3. Select a word in a tutor reply.
  4. Press Cite in the selection toolbar.
  5. Add a comment to the citation.
  6. Send the message from the composer.
- Done when: a citation chip in the composer, then in the sent message; `data/chats/<id>.json` holds the citation
