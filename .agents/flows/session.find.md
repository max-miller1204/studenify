## session.find: Find text in a session

- Starts as: paired, with data
- Surface: `/chat/<id>`
- Reader: browser
- Code folders: `components/session-find.tsx`, `components/session-find-dom.ts`, `src/core/session-find.ts`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open a session at `/chat/<id>`.
  2. Press Ctrl+F.
  3. Type a word from the transcript.
  4. Step to the next match, then the previous one.
  5. Press Esc.
- Done when: the find bar counts the matches and steps through them; Esc closes it
