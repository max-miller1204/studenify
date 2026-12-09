## pairing.wrong-code: Pair with a wrong code

- Starts as: not paired, empty
- Surface: `/pair`
- Reader: browser
- Code folders: `proxy.ts`, `app/pair/`, `app/api/auth/`, `components/pair-screen.tsx`, `lib/browser-pair-handoff.ts`, `src/server/auth-routes.ts`, `src/server/auth.ts`, `src/store/auth.ts`, `selfhost/src/auth-store.ts`
- Steps:
  1. Open `/pair`, then `wait 3000` (a fill before React hydrates is lost and Pair stays disabled).
  2. Fill a made-up code into the "Pairing code" field (`label=Pairing code`, `pair-code`).
  3. Press Pair (`pair-submit`).
- Done when: the `pair-error` refusal shows, the screen stays, no session; the one failed request is `POST /api/auth/browser-session` 401
