## protocol.server-info: Read the server info

- Starts as: not paired, empty
- Surface: `GET /.well-known/learnharness/server`
- Reader: the API client (curl): status, headers and body or stream frames
- Code folders: `src/client-protocol/`, `proxy.ts`, `app/.well-known/`, `app/oauth/`, `src/server/server-info.ts`, `src/server/auth-routes.ts`
- Steps:
  1. Send `GET /.well-known/learnharness/server` with no credential.
- Done when: 200, `Cache-Control: no-store`, exactly the keys `docs/specs/client-protocol.md` names
