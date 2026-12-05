# Merge gate

This file decides whether jeb merges a pull request in this repository on its own or holds it for the owner, `@max-miller1204`. jeb applies it as the last step, after review and verification, to the PR's final diff against `main`.

## Rules for jeb

- jeb merges only as this file allows.
- jeb reads this file from `main` (`git show origin/main:.agents/merge-gate.md` after a fetch), never from the PR's branch. A PR cannot change the rules it is judged by.
- jeb never merges a PR that changes `.agents/merge-gate.md` or anything under `.github/`. The owner merges those.
- GitHub backs the gate up: `.github/CODEOWNERS` names the owner on every Held path below, and the `main` ruleset requires code owner review, so GitHub blocks a PR that touches a Held path until the owner approves it. The Held content rules reach further than CODEOWNERS can, and jeb applies them all the same.

## Classifying a PR

1. **Held** when any changed path matches a Held path (CODEOWNERS pattern syntax), or the diff meets any Held content rule.
2. Otherwise **Cosmetic** when every change only alters how the app looks or reads: copy, spacing, color, icons, layout, docs and comments, with no change to what it does.
3. Everything else is **Logic**.

Not every doc is Cosmetic. `docs/invariants.md` is Held, because the Held content rules rest on it. `AGENTS.md` and anything under `.agents/skills/` steer the agents and the verification the Logic tier relies on, so changes to them are Logic.

A PR that mixes tiers takes the strictest one: Held over Logic over Cosmetic. Any doubt means Held: when jeb cannot describe the change in one short sentence, cannot verify it, or cannot say that a wrong merge would be cheap to revert, it holds the PR.

## Tiers

### Held

The PR waits for the owner. Before asking, jeb does everything the PR's other tier would need (Logic, or Cosmetic when all of it is cosmetic), so the owner's review is the last step. Then jeb asks in the Slack thread with a short summary: what changed and why, which Held paths or rules it hits, the reviews and verification done, the risk, and the PR link. jeb merges only after the owner approves the PR on GitHub, and never merges a change to the gate or `.github/`.

### Cosmetic

One review round (Claude or Codex), a green `Check`, and before and after screenshots of each changed screen on the PR. Then jeb merges.

### Logic

Two review rounds (Claude and Codex), a green `Check`, and a real-browser run of each new or changed flow (the `verify-learnharness` skill), recorded on the PR. Then jeb merges.

### Medium or high risk

A change is medium or high risk when a wrong merge could lose or corrupt learner data, break a flow learners use, fail only on some machines or platforms, or take more than a revert to undo. It also needs logging that would show the failure. On the PR, jeb answers: if this fails on some machine, what is the most likely cause, and what log line or error event would show it? Then it adds that logging in the same PR.

## After a merge

jeb watches the next nightly that includes the merge. If it fails because of the change, jeb fixes it with a new PR through this gate, or reverts the merge when no quick fix is clear.

## Held content rules

Whatever its paths, a diff is Held when it:

- removes or changes a license, a copyright notice, an attribution for ported code, or the upstream credit and AGPL notice (`README.md`, the `license` and `author` fields of `package.json`, source comments naming where code came from);
- reads, stores, sends, logs or redacts a credential, token, API key, signing key or other secret;
- changes which requests need a login session, or where auth, pairing or the updater is wired in, wherever that code lives;
- bumps the major version of `electron`, `electron-builder` or `electron-updater`, which sign, notarize and update the desktop app;
- changes the shape of anything written to the data folder, or how an older record is read back;
- deletes or weakens a test or check that guards a Held path or an invariant in `docs/invariants.md`;
- renames, moves or splits a Held file, or adds a file that belongs to a Held category below but matches no Held path. That PR updates the Held paths in the same PR, here and in `.github/CODEOWNERS`.

## Held paths

Each entry is a CODEOWNERS pattern. `.github/CODEOWNERS` lists exactly these patterns, each owned by `@max-miller1204`, and `.github/scripts/merge-gate.test.cjs` (in `Lint`) fails when the two lists differ, when a pattern matches no tracked file, or when CODEOWNERS gains a catch-all.

### Auth, pairing and sessions

- `/proxy.ts`: decides which routes need a login session, on every request.
- `/src/server/auth.ts`: reads a request's credential, checks that it names a live session, and sets the session cookie.
- `/src/server/auth-routes.ts`: the login, pairing and session revoke routes.
- `/src/server/startup-pairing.ts`: prints the one-time pairing link when the server starts.
- `/src/server/desktop-access.ts`: the same-origin checks some routes add on top of login.
- `/app/api/auth/`: the session, browser-session, pairing-token and client revoke endpoints.
- `/app/oauth/`: `/oauth/token`, where a client trades a pairing code for a bearer token.
- `/app/pair/`: the pairing page.
- `/app/.well-known/`: the server info a client reads before pairing.
- `/components/pair-screen.tsx`: the pairing screen and its credential exchange.
- `/lib/browser-pair-handoff.ts`: hands a newly paired browser its session.
- `/scripts/pair.ts`: `npm run pair`, which writes a pairing link into the auth store.
- `/src/client-protocol/`: the contract paired clients code against: the token exchange, session methods and protocol version.
- `/electron/desktop-api.cjs`: the desktop app's per-launch bearer session with its own server.
- `/electron/remote-server.cjs`: pairs the desktop app with a remote server and trades the code for a token.
- `/electron/remote-window.cjs`: attaches the remote server's bearer token to that window's requests.
- `/electron/server-list-store.cjs`: stores remote-server pairing tokens with the OS keychain (`safeStorage`).
- `/electron/server-list.cjs`: the remote-server list and its pairing flow.
- `/electron/server-list-preload.cjs`: the server list page's bridge, including `pair(origin, code)`.
- `/electron/server-list.html`: the server list page, whose Content Security Policy guards the pairing window.
- `/electron/server-list.js`: turns a pasted pairing link into the server's origin and code, and calls `pair`.
- `/src/server/server-info.ts`: the bootstrap and session methods the server advertises to clients, and the session cookie name.
- `/components/settings/devices-section.tsx`: Settings, Devices: one-time pairing links, their QR code, and client revoke.
- `/instrumentation.ts`: server startup, which wires the startup pairing link and the in-app updater.

The self-host auth store, shared by the server and `lh`, is `selfhost/src/auth-store.ts`, under `/selfhost/`.

### Keys and signing

- `/src/server/keys.ts`: the key manager behind `/api/keys`, and the seam every consumer reads provider keys through.
- `/src/core/auth-keys.ts`: the provider key catalog and its shape rules.
- `/src/core/auth-env.ts`: which keys came from the launch environment and which from the key store.
- `/src/core/custom-provider-auth.ts`: custom provider credential authorization.
- `/src/server/custom-provider-auth.ts`: reads custom provider credentials from their stored record.
- `/app/api/keys/`: the API that reads, writes and deletes provider keys.
- `/app/api/stt/token/`: mints short-lived dictation tokens from the stored Deepgram key.
- `/components/settings/keys-section.tsx`: the API keys page.
- `/electron/chatgpt.cjs`: ChatGPT sign-in (OAuth) in the desktop main process.
- `/electron/chatgpt-ipc.cjs`: the ChatGPT sign-in channel to the local server.
- `/electron/remote-chatgpt.cjs`: ChatGPT sign-in for a remote server's window.
- `/electron/remote-chatgpt-ipc.cjs`: the remote window's ChatGPT sign-in channel.
- `/electron/subscriptions.cjs`: subscription sign-in (GitHub Copilot, Grok).
- `/electron/subscription-store.cjs`: stores and validates subscription credentials.
- `/electron/subscription-ipc.cjs`: the subscription channel to the local server.
- `/electron/web-subscription-browser.cjs`: opens a provider's sign-in page outside the renderer.
- `/src/server/web-subscriptions.ts`: the web server's owner of subscription credential files.
- `/src/server/web-subscription-http.ts`: the routes that drive subscription sign-in on the web server.
- `/electron-builder.yml`: macOS code signing, hardened runtime, notarization and the desktop update publish settings.
- `/build/entitlements.mac.plist`: the entitlements the signed macOS app runs with.

The auth key file adapter is `src/store/auth.ts`, under `/src/store/`. Feed signing and its trusted keys are under `/selfhost/`.

### Update feed and updater

- `/selfhost/`: the `lh` launcher and `install.sh`: install, update, rollback and previews, signed feed verification (`feed-signature.ts`, `trusted-keys.ts`), and the scripts that build, sign and check the feed.
- `/electron/nightly-updater.cjs`: the desktop nightly updater: the feed it reads and what it installs.
- `/electron/update-machine.cjs`: the desktop app's update state, one reducer step per updater event.
- `/electron/update-actions.cjs`: the updater actions behind Update Everything and Check for Updates.
- `/electron/update-everything.cjs`: Update Everything: from the desktop app, brings a self-hosted server and the app up to date.
- `/electron/update-everything-ipc.cjs`: Update Everything's channel from a remote server's window, answered only for that window's main frame.
- `/electron/update-everything-dialog.cjs`: the Update Everything window.
- `/electron/update-everything-dialog-preload.cjs`: the Update Everything window's bridge.
- `/electron/update-everything-dialog.html`: the Update Everything window's page.
- `/electron/update-everything-dialog.js`: the Update Everything window's script.
- `/electron/update-everything-dialog.css`: the Update Everything window's styles, held with the rest of that window.
- `/src/server/self-update.ts`: the in-app updater.
- `/src/server/update-records.ts`: the per-server update records in the data folder.
- `/app/api/updates/`: the update check, download and install routes.

### Release and nightly workflows

- `/scripts/verify-nightly.ts`: checks a nightly's staged assets and manifests before it publishes.
- `/scripts/verify-release.ts`: the release asset and update feed checks the nightly gate builds on.
- `/scripts/generate-release-notes.ts`: writes the nightly's public release notes, with the OpenRouter key.

The workflows themselves are under `/.github/`.

### Permissions and secrets handling

- `/src/agent/tools/fs-shared.ts`: the mandatory denials that keep agents out of credential files and the data folder.
- `/src/agent/tools/file-access.ts`: the learner-source file access policy agents run under.
- `/src/server/file-access.ts`: wires the learner's file access preferences into that policy.
- `/src/core/file-access.ts`: the shape of those preferences.
- `/electron/main.cjs`: the desktop main process: the permission request and check handlers, `safeStorage`, and the desktop update feed it selects.
- `/electron/preload.cjs`: the bridge the local app page gets to the filesystem and providers.
- `/electron/remote-preload.cjs`: the only bridges a remote server's page gets: the updater and ChatGPT sign-in.
- `/next.config.ts`: keeps `auth.json`, credential files and `.env*` out of the server bundle, and sets `frame-ancestors 'none'` and `X-Frame-Options`, which protect the pairing page.
- `/scripts/build-server.mjs`: refuses to build a server that would ship dev secrets.

Secrets in CI are under `/.github/` (environments, `workflow-secrets.test.cjs`). Provider keys and their storage are under "Keys and signing".

### Migrations and schema

- `/src/store/`: the on-disk adapters: format stamps, lazy migrations, atomic writes, and the auth key file.
- `/src/core/contracts/chat.ts`: the persisted chat record shape and its schema stamp.
- `/src/core/contracts/graph.ts`: the persisted graph records and the graph format version.
- `/src/core/settings.ts`: the settings record's shape, schema version and sanitizer, including the file access policy.
- `/config.ts`: where every on-disk record lives (the `LH_DATA_DIR` seam and file paths).
- `/plugins/flashcards/src/store.cjs`: the flashcards plugin's on-disk state and its migration.

### LICENSE and legal text

- `**/*LICENSE*`: every license file: the root AGPL-3.0 `LICENSE`, the plugins' licenses, and those of vendored code.
- `**/THIRD-PARTY.md`: third-party notices.
- `**/licenses/`: bundled license texts and notices.

### `.github/` and the gate

- `/.github/`: workflows (CI, nightly, release), CODEOWNERS, Dependabot settings and CI scripts.
- `/.agents/merge-gate.md`: this file.
- `/docs/invariants.md`: the invariants the Held content rules protect.
