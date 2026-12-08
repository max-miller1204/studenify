---
name: verify-learnharness
description: Prove a change to LearnHarness works in the running app, the way a learner would see it. Boots an isolated instance with a scripted fake model, drives the flows the change touches (scripted e2e tests, live over `npx e2e mcp`, or by hand with jeb's act.mjs as a separate verifier), and passes a flow only when all five layers hold. Keeps the evidence tied to the PR's head commit and files incidental defects. Use on your own after any change to app/, components/, lib/, public/, src/, plugins/, next.config.ts, proxy.ts or package.json, before saying it is done or merging a PR; also when asked to verify, test in the real app, check a UI change, reproduce a bug, or QA a branch.
---

# Verify LearnHarness

Proof means you watched the running app do the thing. Tests passing, code
reading well or a build succeeding is not proof.

## Read first

The `e2e` skill (`.agents/skills/e2e/`, or `npx e2e guide <topic>`) is the
reference for everything e2e does; this skill only says how it applies here.
It drives `e2e.config.ts` and the tests under `tests/e2e/**/*.e2e.ts`. The
node unit tests (`npm test`, `tests/*.test.ts`) are a separate suite.
[shims.md](shims.md) lists every outside service and what its fake (or the
lack of one) leaves undriveable. [features/](features/README.md) maps each
feature to its route, tests and charters.

## Setup, Act, Check

Every verification here follows one rule. **Setup** may use scripts.
**Act** uses only what a learner has. **Check** only reads.

- **Setup**: install and build (`npm ci`, `npm run plugins:setup`,
  `npm run build`, `node scripts/build-server.mjs`); start the isolated
  instance (`tests/e2e/support/serve.ts`, dev or `LH_E2E_SERVER=standalone`)
  with the fake model and its scenario (`LH_E2E_SCENARIO=<file>`); mint a
  pairing code into the instance's data folder (the config's `pairing-code`
  secret, or `scripts/pair.ts` as below); make the fake model fail
  (`POST <fakeControl>/__fake/fail?mode=http500|broken-stream|hang`); seed
  through the API routes Settings uses (as serve.ts does).
- **Act**: in the web UI, clicks, typing, keys, navigation, uploads and
  scrolling: the composer, the question dock, the sidebar, Settings. No
  test-only endpoints, no internal setters, no page JavaScript.
- **Check**: the screen; the instance's folder,
  `$TMPDIR/learnharness-e2e/<port>/` (`/tmp` when `TMPDIR` is unset):
  `state.json`, the stored records under `data/` (`data/chats/<id>.json`,
  the id is in the `/chat/<id>` URL; `data/settings.json`); the fake model's
  request log (`model-requests.jsonl`, the `modelLog` that state.json names:
  one JSON line per request with `n`, `rule`, `request`, `reply`; in a test,
  `sessionRequests(state, goal)` and `modelRequests(state)`); the app log
  (`.e2e/logs/app.log` in an e2e run, the file you send serve.ts's output to
  by hand); the browser console (`trace.md` in e2e, `act.mjs console` by
  hand).

## Launch

The isolated instance is `node tests/e2e/support/serve.ts <port>`. It:

- wipes and creates `$TMPDIR/learnharness-e2e/<port>/` with a throwaway HOME,
  data folder and key store. Your real `data/` and `auth.json` are never read.
  It lives outside the checkout because `next dev` reloads the page when a
  file under the checkout changes.
- runs no provider key (`LH_IGNORE_ENV_KEYS=1`), and sets every variable that
  could point it at real data or a real install (`LH_SELFHOST`, `LH_HOME`,
  the update feed and so on) to an isolated value, because `next dev` loads
  the checkout's `.env*` files and a variable passed to it wins over them
  (every key those files define is passed empty, found with Next's own loader).
  It starts a scripted fake model (`tests/e2e/support/fake-model.ts`) that
  fills the Strong, Cheap and Vision slots as `e2e-strong`, `e2e-cheap`,
  `e2e-vision`. It plays `tests/e2e/support/scenarios/teach.json` (read two
  files, ask one question, acknowledge the answer). `LH_E2E_SCENARIO=<file>`
  picks another scenario.
- serves `next dev` by default. `LH_E2E_SERVER=standalone`
  serves the production build instead: build it first with
  `npm run build && node scripts/build-server.mjs`. In a checkout with a
  `data/` folder, move it aside for the build and back after: the build
  sweeps it into `.next/standalone/` and build-server.mjs refuses that. Use standalone for a
  change to launch config (`next.config.ts`, `proxy.ts`, `package.json`,
  `instrumentation.ts`), for a bug bash and for a by-hand run.
- answers `/api/health`, then seeds the fake model, writes `state.json`
  (data folder, model log, fake model control URL, fixtures, its own `pid`)
  and prints `serve: ready (<mode>) at <url>, state in <file>`. Tests read
  state.json with `instance(app.baseUrl)` from `tests/e2e/support/instance.ts`.
- passes the app's output through with `#token=` redacted: the server prints
  a startup pairing link. Never start the app with `npm run dev` or
  `next start` for verification; that link would print in the clear.

In an e2e run the config's `app.command` starts serve.ts on a free port
(`127.0.0.1:0`), so every run, and every worktree, gets its own app, and its
output goes to `.e2e/logs/app.log`: do not start one beside it. A by-hand run
(below) starts it itself, as Setup.

`next dev` runs one copy per checkout. Your own `npm run dev`, an open MCP
session or a running explorer in the same checkout makes a second dev-mode
run fail: stop the other one, or run with `LH_E2E_SERVER=standalone`, which
any number of instances can share.

## By hand (a verifier on act.mjs)

A verifier that drives the browser itself (jeb's verifier, see jeb's
container below) starts the instance by hand. From the checkout root, after
the build, on a fixed port that nothing else uses (not 8080 or 9222):

```bash
# Setup: start the instance in the background, its output to a file
LH_E2E_SERVER=standalone node tests/e2e/support/serve.ts 3100 > /tmp/lh-3100.log 2>&1 &
# Setup: wait until it is seeded (health answers before seeding ends)
for i in $(seq 240); do grep -q "^serve: ready" /tmp/lh-3100.log && break; sleep 1; done; curl -sf http://127.0.0.1:3100/api/health
# Setup, last: mint a pairing code into its data folder, into a file, printing nothing
(umask 077; LH_DATA_DIR=${TMPDIR:-/tmp}/learnharness-e2e/3100/data node scripts/pair.ts | sed -n "s/^Code: \([^ ]*\) .*/\1/p" > /tmp/lh-pair-code); test -s /tmp/lh-pair-code
```

The instance is ready in seconds on a standalone build. `state.json` is at
`${TMPDIR:-/tmp}/learnharness-e2e/3100/state.json`. Then sign in, as below,
and drive the flows. To stop it, signal serve.ts by the pid state.json names;
it takes the app's process group and the fake model down with it:
`kill <pid>`. Never kill by process name. The instance folder stays until the
next start on that port wipes it.

## The pairing code is never visible

A pairing code signs a browser in. It never appears in a screenshot, a log,
setup.log, a command line, `report.json`, a trace, the handover, the Slack
thread or an issue. The "Pairing code" field on `/pair` is a plain text
input, not masked: anything that captures the screen while it holds the code
captures the code.

- **e2e.** Fill it as `secrets.get("pairing-code")`; live over MCP, call
  `type_secret` with the secret name `pairing-code`. The secret mints a fresh
  one-time code in the instance's data folder (what `npm run pair` does) each
  time it is filled. Never type a code as a string and never open
  `/pair#token=<code>`: both land in `report.json` and the traces. Take no
  `app.screenshot` between the fill and Pair.
- **By hand.** Mint it as the last Setup step (above: a code expires in 5
  minutes and works once). Never run `npm run pair` bare: it prints the code
  and a `/pair#token=` link. Read the file only by shell substitution, so the
  command text never holds the code, and take no screenshot until the
  signed-in page shows:

  ```bash
  node ~/.agent/act.mjs open http://127.0.0.1:3100/ --shot <shots>/01-pairing-signed-out.png
  node ~/.agent/act.mjs fill 'label=Pairing code' "$(< /tmp/lh-pair-code)"
  node ~/.agent/act.mjs click 'role=button[name="Pair"]'
  node ~/.agent/act.mjs text testid=settings-entry
  node ~/.agent/act.mjs screenshot <shots>/02-pairing-signed-in.png
  ```

  The fill and the Pair click carry no `--shot`; the screenshot after the
  signed-in landmark is their evidence. If the pairing screen stays (a
  `pair-error`), clear the field (`fill 'label=Pairing code' ''`) before any
  screenshot. One pairing signs the shared browser in for the whole run (the
  session cookie is named after the port). Mint no code after Setup: a flow
  that cannot sign in is NOT DRIVEN, with the reason. The live view shows the
  field for the moment between the fill and the Pair click; Pair spends the
  code at once, on an instance that listens on loopback only.

A signed-out page shows "Pair this device"; signed in, the sidebar footer's
`settings-entry` shows.

## Doctor

Run these first, and again whenever anything looks off:

```bash
npx e2e list                                   # config loads, every test listed; starts nothing
npx e2e run tests/e2e/pairing.e2e.ts --retries 0   # the app boots, pairing works, a signed-in landmark renders
```

Exit `0` on both means the app starts, the engine runs, and sign-in works.
`auth.setup.e2e.ts` is not the doctor: a setup file alone selects no test.

## Drive

**Sign-in.** `tests/e2e/auth.setup.e2e.ts` fills the `pairing-code` secret into
the "Pairing code" field on `/pair` and saves the session `learner`. A test
that declares `{ session: "learner" }` starts signed in.

**Scripted.** Write or extend a test under `tests/e2e/` for each flow the
change touches (topic `writing-tests`), run only it
(`npx e2e run tests/e2e/<feature>.e2e.ts:<line> --retries 0`), then the whole
suite (`npx e2e run --exclude-tag agent`; add the agent tests
when the change reaches what they drive). Stable handles here are
`data-testid` (`composer`, `question-dock`, `session-row`, `settings-entry`,
`stats-model`), roles and accessible names. Question options are radios
named with their letter badge ("A Blue"), so match them with a RegExp.

**Live.** `npx e2e mcp` is registered in `.mcp.json` and `.codex/config.toml`.
`open_session` starts the same isolated instance; `observe`, `locate` before
you write a locator, then copy each action's `Test line:` into the test
(topic `mcp`). For a signed-in page, `open_session {test: "tests/e2e/pairing.e2e.ts:<line>"}`
with the line of the `test(` call "a code typed on the pairing screen signs the
browser in" runs that test and hands you the session on the screen it ended on,
signed in. Or open a plain session, go to `/pair`, and call `type_secret` with
the secret name `pairing-code` into the "Pairing code" field, then tap Pair. A
setup file alone cannot be opened this way (`NO_TESTS`).

**By hand.** A separate verifier drives each flow through `act.mjs` on the
shared browser, as a learner would. The e2e suite is the builder's scripted
proof and CI's net, not the verifier's Act.

**Agent steps.** `agent.act` and `agent.assert` run on your signed-in coding
agent over ACP: Claude Code (`sonnet`) by default, Codex with
`--agent codex`. They need that CLI signed in (`claude`, `codex login`).
`agent.waitFor`, `agent.extract` and `e2e explore` run e2e's own agent on the
owner's ChatGPT plan (`chatgpt("gpt-6-luna")`), which needs
`npx e2e login openai` once per machine (`--device` prints a code to enter
in a browser; only the user can do it). Prefer a locator wait over
`agent.waitFor` in tests: CI has neither login. Tests with agent steps carry
the tag `agent`. Pair every `agent.act`
with a `screen` check so its recording can replay from `.e2e/cache/`, which
stays on this machine.

**The fake model.** It never judges content. A change to prompts, tool
schemas or provider code needs a real-model look: start a live session and
set a real model in Settings, or add a scenario rule that calls the changed
tool with the new input (and one that fails, `POST <fakeControl>/__fake/fail?mode=http500|broken-stream|hang`).
Each line of the request log names the rule it matched; a rule that never
fired means the scenario fell through to its fallback. Tests share the
instance, so filter by your goal.

**What e2e does not drive.** The web target reaches the web UI and the HTTP API
only. Not driven: the Electron desktop window and the self-hosted `lh`
launcher (`selfhost/`) with its update and rollback flow, which have no
scripted drive beyond their unit tests, and the services [shims.md](shims.md)
lists as not faked. For the first two, run their own tests
(`node --test selfhost/tests/*.test.ts`) and say in the handover that the
surface was not driven.

Signed self-host updates are checked by hand against a test-key build and the
feed fixture (`mise run feed:keys`, `selfhost:test-build`, `feed:publish`,
`feed:serve`; [docs/self-hosting.md](../../../docs/self-hosting.md#testing-signed-updates)),
on a throwaway `LH_HOME` and `LH_SERVICE_NAME`. In the browser, a refused
update shows in Settings → General as `update-problem` and a stale feed as
`update-feed-warning`.

## A pass has five layers

A flow passes only when all five hold. Each is read, never made true.

1. **Completion.** The flow ends where the spec says: the page, the
   landmark, the reply (`/chat/<id>` with the tutor's question in
   `question-dock`, the session row in the sidebar, the setting saved).
2. **Visual.** A screenshot per step shows it (`--shot` by hand,
   `app.screenshot` or the trace in e2e), the pairing code in none.
3. **State.** The stored record and the fake model's request log show the
   right thing: `data/chats/<id>.json` (`storedChat(state, id)`, polled: it is
   written after the screen updates), `data/settings.json`, and the requests
   the flow's goal sent (`sessionRequests(state, goal)`, or the goal's lines
   in `model-requests.jsonl`), each with the rule you expected. Exactly: a
   tool result equals its file byte for byte, not "contains".
4. **No incidental defects.** No unexpected console error or page error, no
   failed request, no error in the app log on the way. Expected noise, from
   `e2e.config.ts`: the fake model's `zz-e2e fallback reply.` for a goal
   without `zz-e2e`, a 503 from `/api/stt/token` (dictation has no key), and
   "Updates unavailable" in the sidebar footer.
5. **No side effects.** Nothing changed that the flow should not touch: other
   sessions and their records, settings the flow does not own, files outside
   the instance folder, the checkout's tracked files (`git status --short`),
   the real `data/` and `auth.json`.

Compare with the answer key, not your idea of right: the `Spec:` issue the PR
links, a shipped spec in `docs/specs/`, or the base commit's behavior. An
existing flow the change touched must behave as on `main`; run the same test
on a `main` worktree when in doubt. Never edit a spec or a test's expectation
to make it pass. Try to break it: the empty input, a reload mid-turn, a
failing model.

## Defects

An unexpected defect or side effect found on the way, even outside the
change, becomes a plain issue in `max-miller1204/studenify` titled
`Defect: <what is wrong>`, with no label: a numbered repro from a fresh
instance, expected, actual, and the evidence (screenshot links, the console
or log lines). The Slack thread is told, with the issue's link. A verifier
writes it in its verdict's Defects section; whoever posts the verdict files
the issue. It fails the change's flow only when it is in the change.

## Evidence

The evidence is about one commit: the PR's head. The handover is a PR comment
whose first line is `Verification handover for <head SHA>`. It names the
verifier (and the fallback, when one ran), then each flow: PASS, FAIL or NOT
DRIVEN, its test or steps, and its evidence links (screenshots, log or console
lines, record excerpts). It lists every surface not driven and why, from
[shims.md](shims.md). The screenshots go into the Slack thread too. A push
after it makes the evidence old: verify the new head again.

Every e2e run writes `.e2e/report.json`; a failed test gets
`.e2e/results/<test>/trace.md` (steps, app log, screen at failure,
screenshots). `--trace on` keeps a trace for passing tests too, `--video`
records each attempt, `app.screenshot("<name>")` saves a named frame. The next
run clears `.e2e/results/`, so a proof that must outlive it runs with
`--output .e2e/proof/<slug>`. The instance's data folder and model log stay
in `$TMPDIR/learnharness-e2e/<port>/` until the next run on that port.

**Screenshots.** Tests tagged `visual` compare pixels with `toHaveScreenshot`
(`math-rendering.e2e.ts`: arrows with labels and `\text` inside colour
boxes). Baselines sit beside the test in `<file>-snapshots/`, named per OS
(`-linux.png`), and CI's Linux runner is the reference: fonts and
antialiasing differ between machines. A change that alters a drawing on
purpose updates its baseline in the same commit: run the test with `-u`, look
at the new image, and if CI then fails on it, take the image CI drew from the
`e2e-report` artifact (`results/<test>/`) and commit that. Never update a
baseline to make an unexplained diff pass. A `-darwin.png` baseline does not
exist: on a Mac, run with `--exclude-tag visual` (or `agent,visual`) or leave
the missing-baseline failure out of the verdict.

CI runs `npx e2e run --exclude-tag agent` on the Linux standalone build
(`.github/workflows/ci.yml`, job Standalone (linux-x64)). It writes the results
to the job summary (`@e2e-dev/github`, with no token), uploads
`.e2e/report.json`, `junit.xml` and `results/` as the `e2e-report` artifact and
`summary.md` as `e2e-summary-<run attempt>`. The `e2e comment` workflow
(`.github/workflows/e2e-comment.yml`, run from the default branch after CI, the
only place with `pull-requests: write`) posts that summary as one PR comment
under a header built from GitHub's own metadata; it runs no PR code, never fails
its run, and skips fork, Dependabot and cancelled runs.
CI is a backstop, not the proof: it never runs agent steps.

## jeb's container

jeb verifies studenify in its own container: Ubuntu 26.04 LTS, Node 26 LTS,
4 CPUs, 8 GiB of memory (the cgroup's `memory.max`), 1 GiB of `/dev/shm`, a
90-minute turn. A repo skill under `~/work` does not load there: the verifier
reads this file.

**The cold sequence**, CI's, passes in about 2 minutes:

```bash
npm ci && npm run plugins:setup && npm run build && node scripts/build-server.mjs \
  && LH_E2E_SERVER=standalone npx e2e run --exclude-tag agent --retries 0 --max-failures 3 --reporter list
```

- `.next/standalone` needs `node scripts/build-server.mjs` before a
  standalone run. Standalone runs the suite in well under a minute, about four times
  faster than dev mode.
- The `visual` test matches CI's baseline there, so only `agent` is excluded.
  The `agent` tests need a signed-in ACP agent, which the container does not
  have: they are not driven there.
- During `next build` the cgroup's `memory.current` reaches the 8 GiB limit
  (page cache included) and reclaims (`memory.events` counts `max`), with no
  OOM kill. Run nothing else heavy beside a build. Read memory from the cgroup
  (`/sys/fs/cgroup/memory.current`, `memory.events`): `/usr/bin/time`'s max
  RSS misses the server and Chromium.
- The clone with `node_modules` and `.next` is about 3.6 GB.

**The verifier.** A verifier separate from the builder (Codex on
`gpt-6-luna` at `xhigh`, or a fresh Claude on Sonnet when Codex is not
available; its verdict's first line says which) gets only the spec or issue,
the PR's head commit and the flow list. The builder starts it with
`node ~/.agent/verify.mjs start --repo <checkout> --sha <head> --spec <file> --flows <file>`
and `wait`s for the verdict, which it posts. It has at most 45 minutes and
ends with the turn. Before it starts, the builder clones the repo under
`~/work`, checks out `<head>` with no tracked change, and starts the shared
browser (`node ~/.agent/browser.mjs start`).

- **Setup** runs as `node ~/.agent/verify.mjs setup '<command>'`, logged in
  `setup.log` before it runs, and only until the first Act step, which ends
  Setup for good. So build, start the instance, wait for it and mint the code
  (in that order, the by-hand commands above) before the first Act step. The
  command is single-quoted, which is why the commands above quote with `"`.
- **Act** drives the shared Chromium only through `node ~/.agent/act.mjs`
  (with no arguments it lists its commands: open, click, fill, type, press,
  select, check, upload, scroll, back, reload, wait, screenshot, text, url,
  title, console). No page JavaScript, anywhere: the browser block refuses it.
  Every Act step is refused while the checkout's tracked files differ from the
  commit: use `npm ci` (never `npm install`) and a standalone build, which
  leave them as they are.
- **Screenshots** go by full path into the attempt's `shots/` folder, named
  `NN-<flow>-<step>.png`; a relative path lands in the checkout and is lost.
  The verdict's `Evidence:` line names the folder (`shots/`, `console.jsonl`,
  `setup.log`).
- **The lock.** The verifier writes only in its own fresh home and `/tmp`
  (where the instance folder and the code file live), the checkout (its
  `.git` read-only) and its evidence folders; no sudo, no Unix sockets, no
  connection to ports 9222 or 8080 (the browser's). Run the app on another
  port, such as 3100.

## Bug bash

Follow topic `bug-bash`. Explorers run on ChatGPT: pass `--agent chatgpt`
(the config's agent with `maxSteps: 40, maxModelCalls: 40`), or give each
posture in the bug-bash config the same `chatgpt("gpt-6-luna")` model. It uses
the owner's plan, so ask before a large fan-out. Here: explore a standalone build
(`LH_E2E_SERVER=standalone`); port `0` already gives each explorer its own
app, so no `reuseExisting`. Write an untracked `e2e.bugbash.config.ts` that
spreads `e2e.config.ts` and gives its agents this context: "The local app has no provider key and its model is a
scripted fake that only follows tests/e2e/support/scenarios/teach.json: a
goal containing zz-e2e gets two file reads, one question and an
acknowledgement; anything else gets 'zz-e2e fallback reply.' Not bugs: that
fallback reply, the 503 from /api/stt/token (no dictation key), and
'Updates unavailable' in the sidebar footer." Charters come from the feature
map (`features/`); every charter there starts signed in, so pass
`--session learner` and raise `--max-steps` and `--timeout` (defaults 8 steps,
10 minutes). Output goes to `.e2e/bugbash/<slug>` (gitignored). A finding is a
bug only once a repro test, `tests/e2e/bugbash/<slug>.e2e.ts` tagged
`bugbash`, fails on the reported defect. Commit only repros of confirmed bugs;
once the bug is fixed, drop the tag and keep the test as a regression.

## Cleanup

The runner stops the app it started, and `close_session` stops the one an
MCP session started; serve.ts takes the fake model down with it. A by-hand
instance stops with `kill <pid>`, the pid from its state.json. Never kill by
process name. Cleanup never removes `.e2e/proof/` or `.e2e/report.json`.

## Helpers

- `tests/e2e/support/serve.ts`: the launcher above.
- `tests/e2e/support/instance.ts`: `instance(app.baseUrl)`, `modelRequests`, `sessionRequests`, `storedChat`, `pairingCode`.
- `tests/e2e/support/fake-model.ts`: the scripted model; its `Scenario`, `Rule` and `Reply` types are the scenario format.
- `scripts/pair.ts`: mints a pairing code (`LH_DATA_DIR` picks the data folder).
