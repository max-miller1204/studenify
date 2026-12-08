## protocol.abort-turn: Abort a turn as a native client

- Starts as: paired, empty (a bearer token, read from a file)
- Surface: `POST /api/activity/abort`
- Reader: the API client (curl): status, headers and body or stream frames
- Code folders: `src/client-protocol/`, `proxy.ts`, `app/.well-known/`, `app/oauth/`, `src/server/server-info.ts`, `src/server/auth-routes.ts`, `app/api/activity/`, `src/server/turn-liveness.ts`
- Steps:
  1. Send a goal that holds `zz-e2e hang` and is a goal text not used before in this instance.
  2. While the turn runs, send `POST /api/activity/abort`.
  3. Send the abort again.
- Done when: 200 while it runs and the turn ends; the second answers 409 `not_running`
