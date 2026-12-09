## protocol.session-turn: Run a turn as a native client

- Starts as: paired, empty (a bearer token, read from a file)
- Surface: `/api/chats`, `/api/chat`, `/api/events` and the session's `/stream`
- Reader: the API client (curl): status, headers and body or stream frames
- Code folders: `src/client-protocol/`, `proxy.ts`, `app/.well-known/`, `app/oauth/`, `src/server/server-info.ts`, `src/server/auth-routes.ts`, `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `app/api/events/`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`
- Steps:
  1. Create a session (`POST /api/chats`, a JSON body such as `{}`; it answers the new session's id).
  2. Send `GET /api/chats`.
  3. Open `/api/events`.
  4. Send `POST /api/chat` with the body `{"chatId":"<chat id>","input":{"type":"text","text":"<goal>"}}`, where the goal holds `zz-e2e slow` and is a goal text not used before in this instance.
  5. Once that POST succeeds, open the session's `/api/chats/<chat id>/stream` (opened while no turn runs, it answers settled and closes at once).
- Done when: the new session in the list; the stream runs `agent_start` … `agent_end`, then `[DONE]`; events name `turn-started`, then `turn-settled`
