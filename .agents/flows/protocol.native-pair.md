## protocol.native-pair: Trade a pairing code for a bearer token

- Starts as: not paired, empty; a fresh pairing code minted into a file in Setup
- Surface: `POST /oauth/token`
- Reader: the API client (curl): status, headers and body or stream frames
- Code folders: `src/client-protocol/`, `proxy.ts`, `app/.well-known/`, `app/oauth/`, `src/server/server-info.ts`, `src/server/auth-routes.ts`, `selfhost/src/auth-store.ts`
- Steps:
  1. Send `POST /oauth/token` (token exchange) with `--data-urlencode subject_token@<code file>`, saving the response to a file.
  2. Send the same exchange again.
  3. Send `GET /api/auth/session` with the bearer token, read from its file.
- Done when: a bearer token; the reused code answers 400 `invalid_grant`; the session check says signed in
