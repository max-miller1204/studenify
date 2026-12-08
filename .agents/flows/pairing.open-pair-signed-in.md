## pairing.open-pair-signed-in: Open the pairing screen while signed in

- Starts as: paired, empty
- Surface: `/pair`
- Reader: browser
- Code folders: `app/pair/`, `components/pair-screen.tsx`, `lib/browser-pair-handoff.ts`
- Steps:
  1. Open `/pair`.
- Done when: redirected to `/`, with no pairing form; the session is kept (`settings-entry` shows)
