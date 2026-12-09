## session.attach-files: Attach a file to a goal

- Starts as: paired, empty
- Surface: `/chat/new` → `/chat/<id>`
- Reader: browser
- Code folders: `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`, `components/attach-files-button.tsx`, `components/attachment-draft.tsx`, `lib/attachment-drafts.ts`, `app/api/attachments/`, `src/server/attachment-routes.ts`, `src/server/attachment-submissions.ts`, `src/store/attachments.ts`, `src/core/attachments.ts`, `components/new-session.tsx`
- Steps:
  1. Press Teaching in the sidebar (`new-session`), which opens `/chat/new`.
  2. Attach a text file with Attach files (its file input is `attach-files-input`).
  3. Send a fresh goal (Targets).
- Done when: Teaching opened `/chat/new` before the goal was sent; the file shows on the learner's message; the record and the attachments folder hold it; the model request carries it
