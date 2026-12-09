## protocol.abort-turn: Abort a turn as a native client

- Starts as: paired, empty (a bearer token, read from a file)
- Surface: `POST /api/activity/abort`
- Reader: the API client (curl): status, headers and body or stream frames
- Code folders: `src/client-protocol/`, `proxy.ts`, `app/.well-known/`, `app/oauth/`, `src/server/server-info.ts`, `src/server/auth-routes.ts`, `app/api/activity/`, `app/api/chat/`, `app/api/chats/`, `src/server/turn-liveness.ts`, `src/server/turn-runs.ts`, `app/api/events/`, `src/server/events-stream.ts`
- Steps:
  1. Create a session (`POST /api/chats`) and open `/api/events`, then send `POST /api/chat` with the body `{"chatId":"<chat id>","input":{"type":"text","text":"<goal>"}}`, where the goal holds `zz-e2e hang` and is a goal text not used before in this instance.
  2. Once that POST succeeds, open the session's `/api/chats/<chat id>/stream`.
  3. While the turn runs, send `POST /api/activity/abort` with the body `{"kind":"turn","id":"<chat id>"}`.
  4. Once the turn has ended (its stream's `[DONE]` and `turn-settled` on `/api/events`), send the same abort again.
- Done when: the first abort answers 200 `{"ok":true}` and the turn ends; the second answers 409 `{"ok":false,"reason":"not_running"}`
