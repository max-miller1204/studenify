## pairing.signed-out-redirect: Open a page signed out

- Starts as: not paired, empty
- Surface: any page (`/`, `/chat/new`), rewritten to the pairing screen
- Reader: browser
- Code folders: `proxy.ts`, `app/pair/`, `components/pair-screen.tsx`, `src/server/auth.ts`
- Steps:
  1. Open `/` with no session.
  2. Open `/chat/new` with no session.
- Done when: "Pair this device", the "Pairing code" field and a disabled Pair button show at that URL; no Settings button (`settings-entry`); no session
