## session.dictation: Dictate into the composer

- Starts as: paired, empty; a Deepgram key set
- Surface: the composer on `/chat/new` or any session page
- Reader: browser
- Code folders: `components/dictation.tsx`, `components/dictation-state.ts`, `app/api/stt/`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open `/chat/new`.
  2. Press Start dictation (`dictation-toggle`, or Ctrl+D) and speak.
  3. Press Stop dictation (`dictation-toggle`).
- Done when: the speech lands in the composer as text
