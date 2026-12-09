# Fork workflow

`max-miller1204/studenify` started from [`amosblomqvist/learnharness`](https://github.com/amosblomqvist/learnharness) and diverges from it on purpose. Nothing from upstream lands on its own: a change worth having is ported by hand as an ordinary PR. Every push to `main` that passes CI becomes a nightly (see [self-hosting](self-hosting.md)).

## CI and the `Check` gate

`.github/workflows/ci.yml` runs on every PR and every push to `main` (design: [specs/ci-foundation.md](specs/ci-foundation.md)). A first `Changes` job reads the PR's diff and skips jobs it can't affect: a docs-only PR runs only lint, and a tests-only PR skips the standalone builds. Pushes to `main` always run everything. The last job, **`Check`**, passes only when every other job passed or was skipped for that reason.

`main` requires `Check`: a PR merges only when its `Check` is green, and **direct pushes to `main` must pass `Check` too.** Push to a branch and open a PR instead. A new push to a PR cancels its older CI run.

Repository admins can bypass the required `Check` (GitHub's default; the rule doesn't enforce it for admins).

When GitHub cancels a job because no hosted runner picked it up (the macOS arm64 queue under capacity constraints), `.github/workflows/ci-runner-retry.yml` re-runs the run's failed jobs and `Check` on its own, at most 3 times per run. Real failures and cancels by a newer push or a person are left alone (design: [specs/ci-runner-retry.md](specs/ci-runner-retry.md)).

The nightly starts only after CI passes on a push to `main`, and builds that exact commit.

## PR previews

Every PR can have a preview build to try on your server with `lh preview <N>` before merging (design: [specs/pr-previews.md](specs/pr-previews.md); running one: [self-hosting](self-hosting.md#trying-a-pr-previews)).

- **Which PRs build one.** Yours (author is the repository owner) on open, push and reopen. Anyone else's, including Dependabot, only when you add the **`preview`** label. Adding it approves the head at that moment: only the build your label started can publish. The label is removed once the preview is published, so add it again after reading new pushes. PRs that change only `docs/` or Markdown build nothing.
- **What you get.** A `preview-pr-<N>` prerelease (both Linux arches, `.sha256` files, its own `latest.json`), replaced by each build and never part of the `nightly` feed, plus one bot comment on the PR naming the commit and the command.
- **How it stays safe.** `.github/workflows/pr-preview.yml` builds on `pull_request` with a read-only token and no secrets, through the nightly's own `selfhost-bundle.yml`. `.github/workflows/pr-preview-publish.yml` (on `workflow_run`, so always `main`'s copy) never runs PR code. It publishes only when the PR is open, its head is the built commit, the build was started by someone with write access, and the PR is yours or that person's adding of `preview` started the build (`selfhost/scripts/pr-preview-check.sh`). It uses only the built-in token. A fork PR can edit its own copy of the build workflow, which is why the publish side checks all of this itself.
- **Cleanup.** Previews of PRs that are no longer open are deleted on every publish run, daily (07:23 UTC), and on a manual run of **PR preview publish**.

## Fork bot (GitHub App)

A merge made with GitHub's built-in workflow token starts no workflows, so the Dependabot merge authenticates as a private GitHub App installed only on this repository (design: [specs/github-app.md](specs/github-app.md)). Each run mints a token that lasts at most an hour, through the shared `.github/actions/fork-bot-token` step, which also makes it the `gh` and `git` credential for the rest of the job. Nothing expires and nothing is tied to your account. Its merges show the App as the actor and run CI and the nightly on `main`.

The App holds Contents, Pull requests, Issues and Workflows write on this repository only. The Dependabot merge asks for Contents, Pull requests and Workflows (merging a GitHub Actions bump edits `.github/workflows/`).

To create it (once, as the repository owner):

1. Open <https://github.com/settings/apps/new>.
2. **GitHub App name:** any globally unique name; PRs show it as `<name>[bot]`. **Homepage URL:** `https://github.com/max-miller1204/studenify`.
3. **Webhook:** untick **Active**.
4. **Repository permissions:** Contents: Read and write; Pull requests: Read and write; Issues: Read and write; Workflows: Read and write. Metadata: Read is set automatically. Nothing under Organization or Account permissions.
5. **Where can this GitHub App be installed?** Only on this account. **Create GitHub App**.
6. Copy the **Client ID** from the App's page. Under **Private keys**, **Generate a private key**; a `.pem` downloads.
7. **Install App** (left menu) → your account → **Only select repositories** → `studenify` → **Install**.
8. Store both as secrets of the `fork-bot` environment, then delete the `.pem` (or keep it in a password manager):

   ```sh
   gh secret set FORK_BOT_CLIENT_ID --env fork-bot -R max-miller1204/studenify   # paste the Client ID
   gh secret set FORK_BOT_PRIVATE_KEY --env fork-bot -R max-miller1204/studenify < path/to/key.pem
   ```

**The key is main-only.** `fork-bot` is an environment whose deployment branch rule allows `main` only (Settings → Environments; design: [specs/simplify-upstream-intake.md](specs/simplify-upstream-intake.md)). The Dependabot merge, the only job that mints the token, uses it with `deployment: false`, so it leaves no deployment records. Any other branch's workflows can't read the key. So the merge can't be test-run from a branch: dispatched from one, the job is refused the environment. Never store the App values as repository secrets again; every branch can read those.

The merge fails with a clear message when either secret is missing. To replace a lost or leaked key, generate a new one on the App's page, store it the same way and delete the old key there. A future workflow that needs more access gets it by adding the permission on the App's page and approving the change on the installation.

## Dependency updates

Dependabot keeps npm (the root and every `plugins/*` package) and GitHub Actions current (design: [specs/dependency-updates.md](specs/dependency-updates.md); config: `.github/dependabot.yml`). Every Monday it opens:

- **One minor/patch PR per ecosystem** with everything that has a minor or patch update (`npm-minor-patch`, `actions-minor-patch`).
- **One PR per major**, across all directories (`npm-major`, `actions-major`). A backlog trickles in five open PRs at a time.
- **A `pi` PR** (npm only) for `@earendil-works/*` (Pi) and `typebox`, kept out of the minor/patch batch.
- **An `e2e` PR** (npm only) for the e2e test framework (`e2e` and `@e2e-dev/*`), with every update type, majors included, kept out of the minor/patch batch and the per-major PRs. The packages move together. A security update of them goes into the grouped security PR instead, since version-update groups never apply to security updates. Like `pi`, an `e2e` PR waits for an agent whatever its update types (see the table below).

Security fixes don't wait for Monday. They arrive as one grouped PR per ecosystem as soon as an advisory needs one.

How a PR merges goes by its update types, whatever its group (a batch, a major, a security PR), with `pi` and `e2e` the two exceptions:

| PR | How it merges |
|---|---|
| Every update in it is minor or patch | The fork bot merges it (squash) once `Check` passes. `.github/workflows/dependabot-merge.yml` runs on `workflow_run` after CI, so it always runs `main`'s copy, and merges the exact commit `Check` passed on with the fork bot App token, so the merge runs CI and the nightly on `main`. The App is a bypass actor of the `main` ruleset, so no review is needed; GitHub auto-merge would wait for one, because it never uses a bypass. |
| An update in it is a major | Waits for an agent, then goes through the merge gate (`.agents/merge-gate.md`) like any other PR. In the gate, a major of `electron`, `electron-builder` or `electron-updater`, or of a GitHub Action (it changes `.github/`), is Held for the owner. The minor and patch updates the fork bot merges (first row) do not go through the gate. |
| `pi`, or any PR touching Pi or typebox, whatever its update types | Arrives red by design. The SDK plugins' lockfiles pin Pi and typebox through their generated `.sdk/package.json`. An agent runs `npm install` at the root, then `npm run sdk && npm install` in each SDK plugin, adapts code to Pi's changes, pushes to the Dependabot branch, and then treats it like a major. |
| `e2e`, or any PR updating `e2e` or `@e2e-dev/*`, whatever its update types | Waits for an agent. It refreshes the checked-in skill with `npx e2e upgrade` until `diff -r .agents/skills/e2e node_modules/e2e/skills/e2e` prints nothing, reads the release notes for breaking 0.x changes (matcher semantics, say) and runs the e2e suite, pushes any fix to the Dependabot branch, and then finishes the PR; the owner merges it under `.agents/merge-gate.md`. |

Dependabot reads the SDK plugins through their committed `.sdk/package.json` (only that file is committed; the rest of `.sdk/` stays generated). `Lint` fails when one is missing or differs from what `npm run sdk` writes.

Dependabot rebases its own PRs when `main` moves, unless someone else has pushed to the branch. In that case comment `@dependabot recreate`. A ported upstream Pi or typebox bump also needs the `.sdk/package.json` files and the plugin lockfiles regenerated, as for the `pi` PR.

**Security overrides.** When an alert's patched version is outside what the parent package allows, an `overrides` entry in the root `package.json` forces it (the older `"katex": "$katex"` entry is not one of these). Each stays only until its removal condition holds:

- `"minimatch@>=7.0.0 <11.0.1": "^11.0.1"`: alert GHSA-g3hv-75wg-m249 (globParts DoS, fixed only in 11.0.1). electron-builder's `app-builder-lib` allows minimatch `^10.2.5` and its `@electron/universal` `^9.0.3`. The version selector applies where a dependent's declared minimatch range intersects the vulnerable range, so only those two move to 11. The 3.x and 5.x copies (eslint, `@eslint/config-array`, `@eslint/eslintrc`, eslint-plugin-import, glob 7, `@electron/asar`, dir-compare, filelist) aren't vulnerable and stay as they are. A future dependency declaring a wide range such as `*` would also be forced to 11. Dev and build only: nothing ships in the app, server or asar. Remove it once electron-builder's tree allows minimatch 11 (without it, `npm ls minimatch` shows no copy in `>=7.0.0 <11.0.1`).

Once, right after the PR that added this merged, the agent turned on Dependabot alerts and security updates (Settings → Code security) and read both back:

```sh
gh api -X PUT repos/max-miller1204/studenify/vulnerability-alerts
gh api -X PUT repos/max-miller1204/studenify/automated-security-fixes
gh api -i repos/max-miller1204/studenify/vulnerability-alerts    # 204 = enabled
gh api repos/max-miller1204/studenify/automated-security-fixes   # {"enabled":true,...}
```

## Secrets

The repository has no repository-level Actions secrets: a workflow on any branch, including one a PR pushes, could read those. Every secret lives in an environment whose deployment branch rule allows `main` only, and a job reads it only by declaring that environment (Settings → Environments). A job from any other branch or tag is refused before it starts.

| Environment | Secrets | Jobs that use it |
|---|---|---|
| `desktop-signing` | `MAC_CSC_LINK`, `MAC_CSC_KEY_PASSWORD`, `APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER` | The signed macOS job of a publishing nightly (`nightly-desktop.yml` job `package-mac-signed`, called by `nightly.yml`). Dry runs and the Windows and Linux jobs run without it. |
| `openrouter` | `OPENROUTER_API_KEY` | Only the nightly's release notes (`nightly.yml`, job `feed`; without the key they fall back to the commit list) |
| `release-signing` | `FEED_SIGNING_KEY` | The nightly's `sign` job |
| `fork-bot` | `FORK_BOT_CLIENT_ID`, `FORK_BOT_PRIVATE_KEY` | Dependabot merges |

None has required reviewers.

A reusable workflow sees only the secrets its caller passes, even in a job that declares an environment, so `nightly.yml` passes the five signing secrets to `nightly-desktop.yml` by name. The calling job has no environment and there are no repository-level copies, so what it passes is empty; the called job's `desktop-signing` environment supplies the values, which win over passed ones.

`.github/scripts/workflow-secrets.test.cjs` (in `Lint`) fails when:

- a job reads one of the signing, notarization or OpenRouter secrets and its `environment:` can resolve to anything but an environment that holds it: no environment, another one, or a value the check can't work out (a variable, a context);
- anything outside a job reads one;
- any expression reads the whole `secrets` context (`toJSON(secrets)`) or a secret by a computed name (`secrets[...]`);
- a call to a reusable workflow uses `secrets: inherit`, passes one of these secrets other than under its own name to a workflow here that declares it, or leaves out one that the called workflow declares;
- a job other than `nightly.yml`'s `feed` takes the `openrouter` environment;
- any workflow asks for `id-token` (GitHub OIDC) permissions.

## One-time repository settings

- **Turn on Issues** (Settings → General → Features → Issues).
- **Enable Actions.** GitHub turns off workflows inherited by a fork until you click "I understand my workflows, go ahead and enable them" on the Actions tab. Nothing builds until then.
- **Branch protection on `main`:** require the `Check` status check, nothing else.
- **The secret environments** in "Secrets" above, each with a deployment branch rule for `main` only, created before any workflow names them (GitHub creates a missing environment on first use, with no branch rule). Keep a spending cap on the OpenRouter key at OpenRouter. Optional: an `OPENROUTER_MODEL` repository variable to change the model.
- **Rulesets on `main` and the bot branches.** The `main` ruleset requires a PR, and the code owner's approval when the PR touches a path `.github/CODEOWNERS` owns, with the owner and the fork bot App as bypass actors. The Dependabot merge relies on the App's bypass. A second ruleset, `protected-branches`, lets only the owner, the fork bot and Dependabot create, push or delete branches matching `refs/heads/dependabot/**/*`, `refs/heads/upstream-*` and `refs/heads/upstream-*/**/*`. The two `upstream-*` patterns are left over from the removed upstream workflows: they block only branches named `upstream-*`, which nothing creates.
- Optional: `PAUSE_NIGHTLY=true` as a repository variable stops publishing nightlies.

## What lives where

| Path | Purpose |
|---|---|
| `selfhost/` | The `lh` launcher, installer, packaging scripts and their tests (`node --test selfhost/tests/*.test.ts`) |
| `src/server/self-update.ts`, `app/api/updates`, `app/api/health` | The in-app updater and the launcher's health check |
| `src/server/data-lock.ts` | One server per data folder |
| `.github/workflows/ci.yml`, `.github/scripts/ci-changes.cjs`, `.github/actions/setup-deps/` | CI, its affected-only gating, and the cached install |
| `.github/workflows/ci-runner-retry.yml`, `.github/scripts/ci-runner-retry.cjs` | Re-runs CI jobs GitHub cancelled for lack of a hosted runner |
| `.github/workflows/nightly.yml`, `feed-check.yml` | Build, publish and verify nightlies |
| `.github/workflows/selfhost-bundle.yml` | The server archive build and gates, shared by the nightly and PR previews |
| `.github/workflows/pr-preview.yml`, `pr-preview-publish.yml` | PR preview builds, their publishing and cleanup (`lh preview` in `selfhost/src/preview.ts`) |
| `.github/dependabot.yml`, `.github/workflows/dependabot-merge.yml`, `.github/scripts/dependabot-merge.cjs` | Dependency update PRs and the fork bot's merge of minor/patch ones |
| `.github/actions/fork-bot-token/` | Mints the fork bot App token for the Dependabot merge |
| `.agents/merge-gate.md`, `.github/CODEOWNERS` | The merge gate: which PRs an agent may merge and which wait for the owner. CODEOWNERS names the owner on the gate's Held paths, so the `main` ruleset's code owner review blocks a Held PR until the owner approves (`.github/scripts/merge-gate.test.cjs` keeps the two in sync) |
| [`fork-roadmap.md`](fork-roadmap.md) | Work considered and deliberately deferred |

## Upstream releases

`upstream.json` at the repository root records the last upstream release reviewed for ports, so no release is read twice or skipped:

| Field | Value |
|---|---|
| `repository` | The upstream repository as `owner/name`: `amosblomqvist/learnharness` |
| `lastReviewedRelease` | That release's tag, `vX.Y.Z`. Only stable `vX.Y.Z` tags count as releases; prerelease tags such as `v0.3.5-preview.1` are skipped |
| `lastReviewedCommit` | The full 40-character SHA of the commit that tag points to |
| `$comment` | A pointer to this section |

Every upstream release whose version is above the recorded one is still to be reviewed, oldest first. A review:

1. **Reads the record.** It is `upstream.json` on `main`, unless a record PR is open: a PR into `main` that changes only `upstream.json`. That PR is the record in flight, so its value counts, and a review updates it instead of opening a second one. Other PRs that touch `upstream.json` do not count. When more than one record PR is open, stop and ask the owner.
2. **Checks the tag.** Upstream tags are annotated, so look up the commit a tag points to with `git ls-remote https://github.com/amosblomqvist/learnharness.git 'refs/tags/vX.Y.Z^{}'` (without `^{}` it names the tag object, not the commit). When the recorded tag no longer points to `lastReviewedCommit`, upstream moved it: stop and ask the owner.
3. **Files issues once.** One issue labeled `upstream` per change worth taking, its body starting with the hidden marker `<!-- upstream-change: amosblomqvist/learnharness vX.Y.Z <change> -->`, where `<change>` is the upstream PR (`#123`), or the full 40-character commit SHA for a change with no PR (the check below is an exact text match). Before filing, it reads the bodies of all issues labeled `upstream`, open and closed, and files nothing for a `<change>` that a marker already names, in any release.
4. **Records the review** in that one PR, which sets `lastReviewedRelease` to the release's tag and `lastReviewedCommit` to the commit that tag points to (looked up as in step 2), and changes nothing else.

`.github/scripts/upstream-json.test.cjs` (in `Lint`) checks the file's shape.
