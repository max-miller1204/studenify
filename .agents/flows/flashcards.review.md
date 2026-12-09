## flashcards.review: Review due flashcards

- Starts as: paired, with data (cards due); Flashcards turned on in Settings → Core plugins
- Surface: `/plugins/flashcards/library`
- Reader: browser
- Code folders: `app/plugins/`, `app/api/plugins/`, `components/plugin-manager.ts`, `components/plugin-view.tsx`, `components/plugin-chrome.tsx`, `components/plugins.tsx`, `src/server/plugins.ts`, `src/server/plugin-host.ts`, `src/server/plugin-transport.ts`, `src/core/plugins.ts`, `plugins/flashcards/`, `components/plugin-surfaces.tsx`, `components/plugin-surface-shell.tsx`
- Steps:
  1. Press Flashcards in the sidebar.
  2. Press Review all, reveal a card (Reveal answer, or Space) and rate it; rating moves the review on.
  3. Close the review (its Close button, or Escape).
  4. Press Practice all.
- Done when: the due counts drop and the charts update; Practice all opens the practice surface ("Flashcard practice")
