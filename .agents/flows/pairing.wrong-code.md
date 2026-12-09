## pairing.wrong-code: Pair with a wrong code

- Starts as: not paired, empty
- Surface: `/pair`
- Reader: browser
- Code folders: `proxy.ts`, `app/pair/`, `app/api/auth/`, `components/pair-screen.tsx`, `lib/browser-pair-handoff.ts`, `src/server/auth-routes.ts`, `src/server/auth.ts`, `src/store/auth.ts`, `selfhost/src/auth-store.ts`
- Steps:
  1. Open `/pair`.
  2. Type a made-up code into the "Pairing code" field.
  3. Press Pair.
- Done when: the `pair-error` refusal shows, the screen stays, no session; the one failed request is `POST /api/auth/browser-session` 401
