## sessions.export-markdown: Export a session as Markdown

- Starts as: paired, with data
- Surface: the sidebar
- Reader: the downloaded file
- Code folders: `components/sidebar.tsx`, `components/sidebar-folders.tsx`, `src/core/session-folders.ts`, `src/server/source-organization.ts`, `src/store/source-organization.ts`, `app/api/graph/sources/`, `app/api/chats/`, `src/core/session-markdown.ts`, `components/sidebar-keyboard.ts`
- Steps:
  1. Click a session row (`[data-testid="session-rows"] [data-session-id="<id>"]`) so it has focus, then press Shift+F10 (act.mjs has no right-click).
  2. Press Export as Markdown… (`ctx-export-md`).
  3. Open the downloaded file.
- Done when: a `.md` file named from the title in base letters, holding the transcript
