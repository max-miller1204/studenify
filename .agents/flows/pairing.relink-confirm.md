## pairing.relink-confirm: Cancel or accept a relink

- Starts as: paired, empty; two fresh plain pairing links, their codes kept out of every artifact
- Surface: `/pair`
- Reader: browser
- Code folders: `proxy.ts`, `app/pair/`, `app/api/auth/`, `components/pair-screen.tsx`, `lib/browser-pair-handoff.ts`, `src/server/auth-routes.ts`, `src/server/auth.ts`, `src/store/auth.ts`, `selfhost/src/auth-store.ts`
- Steps:
  1. Open the first link on `/pair` (`/pair#token=<code>`).
  2. Press Cancel (`pair-confirm-cancel`) in the "Sign in with this link?" dialog.
  3. Open the second link on `/pair`.
  4. Press Sign in with this link (`pair-confirm-accept`) in the confirm dialog.
- Done when: the confirm dialog shows; Cancel keeps the session and posts nothing; accept replaces it (`POST /api/auth/browser-session` with `replace: true`)
