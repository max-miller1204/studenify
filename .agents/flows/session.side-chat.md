## session.side-chat: Ask a side question

- Starts as: paired, with data (a session with a tutor reply)
- Surface: `/chat/<id>`
- Reader: browser
- Code folders: `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`, `components/side-thread.tsx`, `components/side-thread-float.ts`, `components/use-side-thread.ts`, `src/server/side-chat.ts`, `src/agent/side-chat.ts`, `src/core/side-chat.ts`
- Steps:
  1. Open the session at `/chat/<id>`.
  2. Press "Ask a side question" under a tutor passage (`side-conversation-button`; the first one wins).
  3. Type a question in `side-thread-input` and press Send side question (`role=button[name="Send side question"]`); not `label=Side question`, which the dialog also carries.
  4. Press Dock side conversation, then Float side conversation, then Close side conversation.
- Done when: the side thread shows the question and a reply; the main transcript is unchanged
