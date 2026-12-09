## pairing.open-link: Sign in from a pairing link

- Starts as: not paired, empty; a fresh pairing link, its code kept out of every artifact
- Surface: any page
- Reader: browser
- Code folders: `proxy.ts`, `app/pair/`, `app/api/auth/`, `components/pair-screen.tsx`, `lib/browser-pair-handoff.ts`, `src/server/auth-routes.ts`, `src/server/auth.ts`, `src/store/auth.ts`, `selfhost/src/auth-store.ts`
- Steps:
  1. Open the pairing link: `/pair#token=<code>`, or `?token=<code>` on any page.
- Done when: signed in with no typing (`settings-entry` shows); a `/pair#token=` link lands on `/`, a `?token=` link on another page stays on that page
