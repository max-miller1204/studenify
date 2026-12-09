## session.math-reply: Read a reply with math

- Starts as: paired, empty
- Surface: `/chat/<id>`
- Reader: browser
- Code folders: `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`, `components/md-blocks.tsx`, `components/transcript-math.ts`, `src/core/math-delims.ts`
- Steps:
  1. Open `/chat/new`.
  2. Send a fresh goal (Targets) that holds `zz-e2e math`.
  3. Wait for the tutor's reply.
- Done when: the math renders (arrows with labels, `\text` inside colour boxes), with no raw TeX
