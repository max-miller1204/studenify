## protocol.session-image: Fetch a session's image

- Starts as: paired, with data (a record holding an image; a bearer token, read from a file)
- Surface: `GET /api/chats/<id>/images/<snapshot>`
- Reader: the API client (curl): status, headers and body or stream frames
- Code folders: `src/client-protocol/`, `proxy.ts`, `app/.well-known/`, `app/oauth/`, `src/server/server-info.ts`, `src/server/auth-routes.ts`, `app/api/chats/`, `src/server/submission-images.ts`
- Steps:
  1. Send `GET /api/chats/<id>/images/<snapshot>`.
  2. Send it with an unknown id, a malformed id, and the snapshot id on another session.
- Done when: the image bytes for the right id; 404 for the other three
