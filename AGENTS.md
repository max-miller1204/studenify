<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Specs and docs

- New specs are GitHub issues titled `Spec: <topic>`, published by idea-to-spec and revised in place. `docs/specs/` keeps the specs of shipped work.
- Docs hold only what stays true: no status tables, done or later lists, counts, or "currently", "not yet" or "today" claims. Specs are exempt.
- Comments are banned in the TS, JS and CSS files the repo owns; vendored and generated files are left as they are. Only these stay: `@ts-expect-error` with no other text, while TypeScript still needs it; bundler hints such as `turbopackIgnore`; an `eslint-disable` that names its rule; a `#!` line; in `.js`, `.cjs` and `.mjs` files, a doc comment that holds only type tags (`@type`, `@param`, `@returns`, `@typedef`, `@template`) and no prose, since TypeScript reads types from it (strip the prose from such a comment and keep its tags); `/** */` doc comments in the sources the plugin SDK is built from (`scripts/build-plugin-types.mjs`) that the published API reference prints: its types, their members and the supporting types they use (`scripts/build-plugin-api-reference.mjs`, kept in sync by `tests/plugin-api-reference.test.ts`); and in a ported file one `//` line of MIT license header, its first line or the one right after `#!`, ending `See THIRD_PARTY_NOTICES.md.`, which stays as it is: changing it is Held under `.agents/merge-gate.md`. Put the why in the PR description or the Spec issue.
- `npm run lint` enforces that rule with `scripts/check-comments.mjs`, with no suppressions; lefthook runs it on staged files at commit, and the Claude Code hook in `.claude/settings.json` blocks a Write or Edit that adds a comment. Set lefthook up once with `mise trust && mise install`.
- Upstream ports are written with no comments beyond those forms.

## Lint

- `eslint.config.mjs` and its local plugin `eslint-rules/` enforce the browser import law (no server, agent or store modules, or `react-dom/client`, in browser code), exact assertions in tests and no type cast on parsed JSON. `eslint-suppressions.json` holds only old violations; new code follows the rules. After fixing a suppressed one, run `npx eslint . --prune-suppressions`: `npm run lint` fails while a suppression outlives its violation.

## Verification

- Prove a change in the running app with the `verify-learnharness` skill (`.agents/skills/verify-learnharness/`), built on e2e (`e2e.config.ts`, `tests/e2e/`), before saying it is done or merging. When a route or label a test relies on changes, update the test, its feature file and the flow files in `.agents/flows/` that name it in the same commit.

## Flows

Flow map: `.agents/flows/`

Flow registry: `max-miller1204/atlas` `registry/studenify.md`

- Pick the flows a PR is verified on with the `flow-finding` skill in jeb's toolkit: the spec's flows, then the flows the diff adds, then every registry flow whose code folders the diff touches.
- A new or changed flow gets its map entry in the same PR, before verification.
- Results go to the registry repo through a verifier or Atlas run, never into the PR they verify.

## User data

- On-disk user data acquires compatibility obligations: persistent-schema changes are migrations with tolerant reads, not free edits plus wipe-your-dev-data. `data/jobs/` is scratch/transient, with no obligation.
