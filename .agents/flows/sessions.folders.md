## sessions.folders: Make, rename, nest and delete folders

- Starts as: paired, empty
- Surface: the sidebar
- Reader: browser
- Code folders: `components/sidebar.tsx`, `components/sidebar-folders.tsx`, `src/core/session-folders.ts`, `src/server/source-organization.ts`, `src/store/source-organization.ts`, `app/api/graph/sources/`
- Steps:
  1. Press Add folder in the sidebar (`sidebar-add-folder`), type a name in the new row's field (`source-name-input`), press Enter.
  2. Click the folder's row (`role=button[name="Collapse folder <name>"]`, or "Expand folder <name>" when shut) so it has focus, press Shift+F10, press Rename (`folder-ctx-rename`), type a new name (the old one is selected) and press Enter.
  3. Open the folder's menu the same way, press New subfolder (`folder-ctx-new-subfolder`), type a name and press Enter.
  4. Open the subfolder's menu the same way and press Delete (`folder-ctx-delete`); an empty folder goes at once, with no dialog.
  5. Reload the page.
- Done when: the folder rows appear, rename, nest and go; their open state is kept after reload
