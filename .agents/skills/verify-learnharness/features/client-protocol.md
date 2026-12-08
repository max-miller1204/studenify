# Client protocol

## Sub-features

- `GET /.well-known/learnharness/server` is public and uncached; it names the server, the protocol version, the auth methods and the capabilities (docs/specs/client-protocol.md).
- A request naming another protocol version (header `X-LearnHarness-Protocol`, or `?protocol=` on the two streams) gets 426 before the login check; one naming the right version, or none, goes on to it.
- A native client trades a one-time pairing code for a bearer token at `/oauth/token`, lists, creates and opens sessions, sends, watches the turn stream and the notification stream, and stops a running turn at `/api/activity/abort`.

## How to get to it (user POV)

Native clients, such as the desktop app pointed at a server, use it; there is no screen for it in the web UI.

## Driving it with e2e

`tests/e2e/client-protocol.e2e.ts`: raw `fetch` against `app.baseUrl`, no browser. It mints pairing codes with `createPairingLink` (`selfhost/src/auth-store.ts`) in the instance's data folder. Its turns use the fake model's `zz-e2e slow` (a reply held back briefly, so the turn stream is live) and `zz-e2e hang` (a reply held back until the turn is aborted) goals from `tests/e2e/support/scenarios/teach.json`. The image test writes a snapshot into the stored record, since `show_image` belongs to the teacher phase. Streams are opened before the send (the response head means the app has subscribed), and frames keep their `event:` names.

## Proof

The status, headers and body of each answer against the spec: exact server-info keys, 426 with `protocol_incompatible` for every refused request, the turn stream's `agent_start` through `agent_end` and `[DONE]`, the notification stream naming `turn-started` then `turn-settled` for the chat, a settled stream saying `turn-settled`, an image fetched by its snapshot id (and no other id, or session, finding it), and abort answering 200 while it runs and 409 after.

## Requests

These drives send the failed requests below on purpose (`tests/e2e/client-protocol.e2e.ts`, raw `fetch`, no cookie); each is expected only at its step, and any other failure is a defect. They use Node `fetch`, so the browser console and trace do not show them. Running `tests/e2e/client-protocol.e2e.ts` checks the statuses it asserts, and the reused code only as a 4xx (`>= 400`, below 500). The exact `400` with `invalid_grant` is the server's answer (`src/server/auth-routes.ts`), which the test does not assert: it needs a redacted capture of that exchange, otherwise the handover names it unchecked. A by-hand curl drive is judged against the spec (`docs/specs/client-protocol.md`), not this table.

| Method and path | Status | Step |
|---|---|---|
| `POST /oauth/token` | 400 (`invalid_grant`; the test asserts only a 4xx) | `pair()`: the second exchange of the same one-time code, sent in each flow that calls `pair()` (not the server-info flow) and asserted in the native client flow |
| `GET /api/health`, `GET /api/auth/session`, `GET /api/chats`, `GET /pair`, `GET /chat/new`, `POST /oauth/token` | 426 | version matrix: header `X-LearnHarness-Protocol` of `2`, `0`, `1.0`, `abc` or empty, signed out and with the bearer |
| `GET /api/chats` | 401 | no bearer, header absent or `1`; also `?protocol=2` (the query applies to the two streams only); also `Authorization: Bearer nope` with header `1` |
| `GET /api/chats` | 426 | the bearer with header `2` |
| `GET /api/events?protocol=2`, `GET /api/chats/chat_zz_e2e_missing/stream?protocol=2` | 426 | no header, no credential |
| `GET /api/events?protocol=1` | 401 | no credential, no header |
| `GET /api/events?protocol=2` | 401 | no credential, header `1` |
| `GET /api/events?protocol=1` | 426 | no credential, header `2` |
| `GET /api/events?protocol=2` | 426 | the bearer, no header |
| `GET /api/chats/<id>/images/<64 zeros>`, `GET /api/chats/<id>/images/zz-missing`, `GET /api/chats/<other id>/images/<snapshot id>` | 404 | the image flow: an unknown id, a malformed id, and the snapshot id on another session |
| `POST /api/activity/abort` | 409 (`not_running`) | the abort flow: the second abort, after the turn ended |

A 401, 404 or 4xx anywhere else, or a request to a route that does not exist, is a defect.

## Gotchas

- The shape of the contract is pinned separately by `tests/client-protocol.test.ts`; this drive is the running server.
