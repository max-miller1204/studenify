## graph.chains-folders: Add a folder and rename sources

- Starts as: paired, with data
- Surface: `/`
- Reader: browser
- Code folders: `app/page.tsx`, `components/home.tsx`, `components/graph-view.tsx`, `components/graph-canvas.ts`, `components/chain-table.tsx`, `app/api/graph/`, `src/server/graph.ts`, `src/store/graph.ts`, `src/core/graph.ts`, `src/core/chains.ts`, `src/server/source-organization.ts`, `src/store/source-organization.ts`, `components/source-folder-tree.tsx`
- Steps:
  1. Open `/` and press Chains (`open-chain-table`).
  2. Press the table's Add folder (`add-source-folder`; the sidebar has another Add folder), type a name in `source-name-input` and press Enter.
  3. Rename a source: click its name in the table (`[data-testid="chain-table"] >> role=button[name="<title>"]`, titled Rename), fill `source-name-input` with a new name and press Enter. Rename the folder the same way.
- Done when: the folder row shows; the new names show in the table and the sidebar
