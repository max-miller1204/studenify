## pairing.enter-code: Pair this browser with a typed code

- Starts as: not paired, empty; a fresh pairing code minted into a file in Setup
- Surface: `/pair`
- Reader: browser
- Code folders: `proxy.ts`, `app/pair/`, `app/api/auth/`, `components/pair-screen.tsx`, `lib/browser-pair-handoff.ts`, `src/server/auth-routes.ts`, `src/server/auth.ts`, `src/store/auth.ts`, `selfhost/src/auth-store.ts`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open `/pair`, then `wait 3000`: `open` returns before React hydrates, and a fill made earlier is lost (Pair stays disabled).
  2. Fill the "Pairing code" field (`label=Pairing code`, `pair-code`) from the code file; never `type` into it (typing appends); take no unmasked screenshot until the signed-in landmark shows.
  3. Press Pair (`pair-submit`). If Pair stays disabled or `pair-error` shows, retry as SKILL.md's Sign in says (a failed try does not spend the code).
  4. Wait for Settings (`settings-entry`) in the sidebar footer.
  5. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Devices in its nav (`settings-nav-devices`).
- Done when: the home graph shows with Settings (`settings-entry`) in the sidebar footer; Settings → Devices lists this browser as "This device"
