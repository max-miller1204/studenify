## protocol.version-mismatch: Send requests naming another protocol version

- Starts as: not paired, empty; a bearer token from a fresh pairing code, read from a file
- Surface: `/api/*`, `/oauth/token` and pages
- Reader: the API client (curl): status, headers and body or stream frames
- Code folders: `src/client-protocol/`, `proxy.ts`, `app/.well-known/`, `app/oauth/`, `src/server/server-info.ts`, `src/server/auth-routes.ts`
- Steps:
  1. Send requests to `/api/*`, `/oauth/token` and a page with `X-LearnHarness-Protocol` set to `2`, `0` and `abc`, signed out.
  2. Send the same with the header `1` and with no header.
  3. Repeat both with the bearer token.
- Done when: 426 `protocol_incompatible` before the login check; the right version, or none, goes on to the login check
