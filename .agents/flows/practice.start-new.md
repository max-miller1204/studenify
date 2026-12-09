## practice.start-new: Start a practice session

- Starts as: paired, empty
- Surface: `/chat/new?mode=practice` → `/chat/<id>`
- Reader: browser
- Code folders: `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`, `components/new-session.tsx`, `components/practice-dock.tsx`
- Steps:
  1. Press Practice in the sidebar (`new-session-practice`), or pick Practice mode on `/`.
  2. Type what to practise in `label=What do you want to practice?` (or `[data-testid="composer"] >> role=textbox`), a text not used before in this instance.
  3. Press Enter.
- Done when: "New practice session" first, then a session with the Practice chip, a practice row (dumbbell) in the sidebar, and a record of kind `practice`
