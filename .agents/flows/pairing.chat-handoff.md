## pairing.chat-handoff: Open a chat handoff link

- Starts as: paired, with data; a fresh handoff link to one of its sessions, its code kept out of every artifact
- Surface: `/pair`
- Reader: browser
- Code folders: `proxy.ts`, `app/pair/`, `app/api/auth/`, `components/pair-screen.tsx`, `lib/browser-pair-handoff.ts`, `src/server/auth-routes.ts`, `src/server/auth.ts`, `src/store/auth.ts`, `selfhost/src/auth-store.ts`
- Steps:
  1. Open the handoff link (`/pair#token=<code>&chat=<id>`).
- Done when: the target chat opens at `/chat/<id>`, with no dialog and no `POST /api/auth/browser-session`
