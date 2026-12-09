## session.attach-files: Attach a file to a goal

- Starts as: paired, empty
- Surface: `/chat/new` → `/chat/<id>`
- Reader: browser
- Code folders: `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`, `components/attach-files-button.tsx`, `components/attachment-draft.tsx`, `lib/attachment-drafts.ts`, `app/api/attachments/`, `src/server/attachment-routes.ts`, `src/server/attachment-submissions.ts`, `src/store/attachments.ts`, `src/core/attachments.ts`
- Steps:
  1. Open `/chat/new`.
  2. Upload a text file into `attach-files-input` (act.mjs `upload`); the Attach files button opens a Files/Folder menu and a native picker, which act.mjs cannot drive.
  3. Type a goal in the composer (`[data-testid="composer"] >> role=textbox`) that holds `zz-e2e` and is a goal text not used before in this instance (the fake model fires each `times: 1` scenario rule once per goal text), then press Enter.
- Done when: the file shows on the learner's message; the record and the attachments folder hold it; the model request carries it
