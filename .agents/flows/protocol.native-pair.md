## protocol.native-pair: Trade a pairing code for a bearer token

- Starts as: not paired, empty; a fresh pairing code minted into a file in Setup
- Surface: `POST /oauth/token`
- Reader: the API client (curl): status, headers and body or stream frames
- Code folders: `src/client-protocol/`, `proxy.ts`, `app/.well-known/`, `app/oauth/`, `src/server/server-info.ts`, `src/server/auth-routes.ts`, `selfhost/src/auth-store.ts`
- Steps:
  1. Send `POST /oauth/token` as a form (`application/x-www-form-urlencoded`) with `grant_type=urn:ietf:params:oauth:grant-type:token-exchange`, `subject_token_type=urn:learnharness:params:oauth:token-type:pairing-code` and `--data-urlencode subject_token@<code file>`, saving the response to a file.
  2. Send the same exchange again.
  3. Send `GET /api/auth/session` with the bearer token (`Authorization: Bearer <access_token>`), read from its file.
- Done when: 200 with an `access_token` and `token_type` `Bearer`; the reused code answers 400 `invalid_grant`; the session check says signed in
