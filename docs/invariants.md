# Invariants

Properties every release keeps. Each states its rule, where the code enforces it, and the tests that guard it. `tests/invariants.test.ts` holds this file to that shape: every test file named here exists and matches the globs of the command its list names (`npm test` in `package.json`, whose globs CI's Test step runs as they are, or the Launcher tests job in `.github/workflows/ci.yml`), and the signed-update, remote-access and user-data invariants each name a fast-check property test whose every `fc.assert` call outside a skipped or todo test passes a numeric `seed` in its options. Changing an invariant is recorded in its Spec issue (a GitHub issue titled `Spec: <topic>`), and the change to this file goes in the same PR as the code.

## INV-UPDATE-1

**No self-host install activates code whose feed lacks a valid trusted signature.**

Why: a self-hosted install updates from `latest.json` on the fixed `nightly` GitHub release and checks each archive against the SHA-256 the feed names. Both live on GitHub releases, so anyone who can write releases (a token with Contents write) could replace an archive and its hash together. The trust anchor is therefore a key that only the nightly's signing job holds, not a file on GitHub:

- Installs trust two Ed25519 keys, listed only in `selfhost/src/trusted-keys.ts`: `current`, which the nightly signs with, and `spare`, whose private half is kept offline. The current private key lives only in the `release-signing` GitHub environment (secret `FEED_SIGNING_KEY`) and the owner's personal 1Password vault; the spare lives only in that vault.
- A shipped build has no way to trust other keys at run time: no environment variable and no flag. Only `selfhost/scripts/test-build.ts` makes a build that trusts throwaway test keys.
- A new key ships in a release signed by a key the installs already trust. If the current private key is lost or exposed, the spare signs the release that replaces it.
- `latest.json.sig` is one line, `ed25519 <key id> <base64 signature>`, over the exact bytes of `latest.json`; the key id is the first 16 hex digits of the SHA-256 of the key's SubjectPublicKeyInfo (DER).

What signing leaves out:

- A token that can only write releases can withhold updates (the stale-feed warning shows that), but anything it publishes is refused.
- It does not protect against code that lands on `main`: the nightly builds and signs whatever passes CI there.
- A fresh install is trust on first use: `install.sh` itself is fetched from the release unauthenticated. Every update after that is verified.
- The Windows and Linux desktop apps are outside it; the Mac desktop app relies on Apple's code signing.
- Versions installed before installs checked signatures have no receipt, so `lh use` and `lh rollback` refuse them unless the person at the machine types `--allow-unverified`. The launcher's automatic rollback of a failed update is unchanged.

Enforced by:

- `selfhost/src/feed-signature.ts` and `verifyFeedBytes` in `selfhost/src/release.ts`: the signature, the trusted keys (`selfhost/src/trusted-keys.ts`), the track and the feed's shape, with `latest.json` capped at 1 MiB and its signature at 1 KiB.
- `stageVersion` and `installStagedVersion` in `selfhost/src/release.ts`: a version folder is put in place only from an archive that matches the signed hash, and its receipt (`runtime/feed-receipts/<v>.json`, outside anything an archive unpacks into, bound to that folder by a nonce written into it after unpacking) is written only then. `readProvenance` reads a missing, unreadable or mismatched receipt as unverified.
- `activationProblem` in `selfhost/src/release.ts`, checked by the launcher's supervisor (`selfhost/src/supervisor.ts`) before every switch, including a pending trial at service start, which is abandoned when its target is unverified (the snapshot is restored and the active version starts), and by `lh use` and `lh rollback` (`selfhost/lh.ts`). Only `--allow-unverified`, typed by the person at the machine, gets past it.
- `selfhost/install.sh`, stamped with the trusted keys by `selfhost/scripts/stamp-install.ts`.
- The nightly's `sign` job in `.github/workflows/nightly.yml`, and `selfhost/scripts/feed-check.ts`, which never promotes an unsigned feed.

Guarded by:

Tests (`npm test`):

- `tests/signed-updates-property.test.ts`: any change to the feed bytes, the signature, the key or the archive never leads to an activated version (fast-check, seeded).
- `tests/self-update.test.ts`
- `tests/nightly-workflow.test.ts`

Launcher tests (`node --test selfhost/tests/*.test.ts`):

- `selfhost/tests/feed-signature.test.ts`
- `selfhost/tests/install-script.test.ts`
- `selfhost/tests/supervisor.test.ts`
- `selfhost/tests/update-command.test.ts`
- `selfhost/tests/feed-publishing.test.ts`

By hand:

- Against a test-key build and the feed fixture: [self-hosting: testing signed updates](self-hosting.md#testing-signed-updates).

## INV-BOUNDARY-1

**`components/`, `lib/`, `src/core/` and `src/client-protocol/` import no server, agent or store module; `app/` reaches `src` only through the `@/src/core` and `@/src/server` barrels; none of those five folders imports `react-dom/client`; and the settings dialog and the sidebar sit on no runtime import cycle.**

The first four folders ship to the browser and the plugin SDK, so a server import leaks Node code or data into them. `app/` holds the transport and the server components as well as pages, so it may import the server barrel. The browser sources (`BROWSER_SOURCES`), and which `src` layers each folder and layer may import, are set in [`eslint.config.mjs`](../eslint.config.mjs) by its `import/no-restricted-paths` zones; [architecture](architecture.md#code-boundaries) describes the layers. The settings dialog and the sidebar mount on every signed-in page, and a runtime import cycle through either can make the production server render a provider before its module has initialized.

Enforced by:

- The `import/no-restricted-paths` zones in `eslint.config.mjs`.
- `studenify/no-react-dom-client` (`eslint-rules/index.mjs`) in every browser source (`BROWSER_SOURCES`).
- `npm run lint`, which CI's Lint job runs on every PR.

Guarded by:

Tests (`npm test`):

- `tests/lint-rules.test.ts`: the repo's ESLint config refuses an import across each zone with that zone's message, and bans `react-dom/client` in every import form.
- `tests/import-cycles.test.ts`

## INV-REMOTE-1

**Remote access needs pairing and a valid session.**

Every page and API route needs a valid session, except the pairing and status routes in `PUBLIC_PATHS` (`proxy.ts`). The login gate, `proxy`, checks every path its matcher covers; a route the matcher leaves out, other than static files, checks the session in its own handler. A request passes only with the cookie or bearer token of a session that is signed by this server, not revoked and not expired. A browser or phone gets one only by claiming a pairing code, which works once and expires (`PAIRING_TTL_MS`). The desktop app that runs its own server gets one with that server's bootstrap secret, and `lh` gets a short, hidden CLI session (`CLI_SESSION_TTL_MS`) on the machine itself. Paired sessions last until they are unpaired.

Enforced by:

- `proxy`, `PUBLIC_PATHS` and the matcher in `proxy.ts`.
- `authenticate` and `readCredential` in `src/server/auth.ts`: the cookie (only under the cookie Origin rule) or the bearer token. The routes the matcher leaves out call `authenticate` in their handlers, through `attachmentOwner` (`src/server/attachment-submissions.ts`) or `authRefusal` (`src/server/auth.ts`).
- `selfhost/src/auth-store.ts`: pairing codes stored hashed and spent once, sessions signed with the server's own key, revocation and expiry.
- `src/server/auth-routes.ts`: browser pairing, the token exchange, and unpairing devices.

Guarded by:

Tests (`npm test`):

- `tests/remote-access-property.test.ts`: in random sequences of pairing, unpairing, session expiry and requests, the login gate, `proxy`, never lets an unpaired or expired client's request to an API route (`/api/chats`) through, checked against a model of who is paired (fast-check, seeded, with the expiry boundaries as fixed examples). The routes the matcher leaves out are covered by their handlers' tests below.
- `tests/plugin-document-browser-access.test.ts`: the plugin document route, which the matcher leaves out, refuses a signed-out or forged request in its handler, as `proxy` does.
- `tests/plugin-document-proxy.test.ts`: the same route refuses a missing, wrong or forged bearer token before it reads the upload.
- `tests/remote-attachments.test.ts`: the attachment upload route, which the matcher leaves out, refuses an upload from an unpaired device.
- `tests/login-gate.test.ts`
- `tests/auth-routes.test.ts`
- `tests/cross-site-cookie.test.ts`

Launcher tests (`node --test selfhost/tests/*.test.ts`):

- `selfhost/tests/auth-store.test.ts`

## INV-DATA-1

**Saved user data survives updates: it is read tolerantly and changed only by a migration.**

A newer build reads every shape an older build saved. In the render settings, and inside a known settings section that is an object, a field of the wrong type or out of range is replaced by its default or the nearest allowed value (file access that can't be read becomes restricted, with no folders). A known settings section of the wrong type (`general: "x"`) is kept as it was, as is a `models` section with no valid entry; only `dictation` and `claudeCode` of the wrong type, and a `compaction` array, become empty. An old shape is upgraded on read (the render settings' switch to world units, the settings' dropped `chat` section). Unknown keys are dropped from the render settings and from inside a settings section; an unknown top-level settings section is kept as it is. That read is the migration, so running it again changes nothing, it leaves a valid current record as it is, and saving a valid current record then reading it gives back that record. A chat or graph record stamped by a newer build is refused, not overwritten. A save writes a temp file and renames it over the old one, so a failed save leaves the old file whole, except on Windows: when another program holds the file open past a short retry, a store that passes `allowInPlaceFallback` writes it in place instead. `data/jobs/` is scratch and carries no such obligation.

The settings round trip holds for the sections the settings check (`src/server/settings-body.ts`) accepts: the store itself reads some others back differently (an `agent` section that is not an object, a Windows folder on Linux), and a save over a file whose file access can't be read keeps file access restricted.

Enforced by:

- `sanitizeUserSettings` in `src/core/settings.ts` and `sanitizeRenderSettings` in `src/core/render-settings.ts`, which every read and write of `src/store/settings.ts` and `src/store/render-settings.ts` goes through.
- The format stamps in `src/store/chats.ts` and `src/store/graph-format.ts`.
- `writeFileAtomicSync` in `src/store/atomic-write.ts`.
- AGENTS.md's User data rule: a persistent-schema change is a migration with tolerant reads.

Guarded by:

Tests (`npm test`):

- `tests/user-data-property.test.ts`: running a migration twice is the same as running it once, the migration leaves a valid current record unchanged, and saving then reading a store gives back what was saved (fast-check, seeded).
- `tests/settings.test.ts`
- `tests/settings-store.test.ts`
- `tests/render-settings.test.ts`
- `tests/schema-stamps.test.ts`
- `tests/store-writes-atomic.test.ts`
- `tests/models-settings-repair.test.ts`
