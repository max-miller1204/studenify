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
feature to its route, tests and charters. The [flow map](../../flows/README.md)
lists every learner flow, one file per flow.

## Setup, Act, Check

Every verification here follows one rule. **Setup** may use scripts.
**Act** uses only what a real user of the surface has. **Check** only reads.

- **Setup**: install and build (`npm ci`, `npm run plugins:setup`,
  `npm run build`, `node scripts/build-server.mjs`); start the isolated
  instance (Launch) with the fake model and its scenario
  (`LH_E2E_SCENARIO=<file>`); mint a pairing code into the instance's data
  folder (Sign in); make the fake model fail (The fake model, under Drive);
  seed through the API routes Settings uses (as serve.ts does).
- **Act**: on a browser flow, what a learner does in the web UI: clicks,
  typing, keys, navigation, uploads and scrolling in the composer, the
  question dock, the sidebar and Settings. On an HTTP API flow (a native
  client's, [features/client-protocol.md](features/client-protocol.md)), the
  requests that client sends and the streams it reads. No test-only
  endpoints, no internal setters, no page JavaScript.
- **Check**: only reads. What it reads is the five layers of a pass, below.

## Launch

The isolated instance is `node tests/e2e/support/serve.ts <port>`. It:

- wipes and creates `$TMPDIR/learnharness-e2e/<port>/` (`/tmp` when `TMPDIR`
  is unset) with a throwaway HOME, data folder and key store. Your real
  `data/` and `auth.json` are never read. It lives outside the checkout
  because `next dev` reloads the page when a file under the checkout changes.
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
  and prints `serve: ready (<mode>) at <url>, state in <file>`. A failure
  prints another `serve: ` line (no build, the app exited, a timeout, seeding
  failed) and exits. Tests read state.json with `instance(app.baseUrl)` from
  `tests/e2e/support/instance.ts`.
- passes the app's output through with `#token=` redacted: the server prints
  a startup pairing link. Never start the app with `npm run dev` or
  `next start` for verification; that link would print in the clear.

In an e2e run the config's `app.command` starts serve.ts on a free port
(`127.0.0.1:0`), so every run, and every worktree, gets its own app, and its
output goes to `.e2e/logs/app.log`: do not start one beside it. By hand,
Setup starts it: see jeb's container.

`next dev` runs one copy per checkout. Your own `npm run dev`, an open MCP
session or a running explorer in the same checkout makes a second dev-mode
run fail: stop the other one, or run with `LH_E2E_SERVER=standalone`, which
any number of instances can share.

## Sign in

A pairing code signs a browser in, and it is never visible: not in a
screenshot, a video, a log, setup.log, a command's text, `report.json`, a
trace, the handover, the Slack thread or an issue. The one exception: by
hand, the live view shows the field between the fill and Pair (jeb's
container says why). A code in a CI artifact is a dead one (e2e, below). The
"Pairing code" field on `/pair` is a plain text input, not masked (e2e masks
secure fields only): anything that captures the screen while it holds the
code captures the code.
Never run `npm run pair` bare (it prints the code and a `/pair#token=`
link) and never type a code as a string. A pairing link (`?token=` or
`#token=` on any URL, and a `#chat=` handoff on `/pair`) carries a live code: a link flow
is NOT DRIVEN by hand, and is driven only by a test or a runner that keeps the
code out of every artifact (the URL redacted). The pairing screen, its locators and the signed-in landmark are in
[features/pairing.md](features/pairing.md). Settings → Devices' "Create
pairing link" shows a live link (`pair-url`), the code in plain text
(`pair-code-display`) and a QR in `pair-link-panel` until Close. By hand
(act.mjs has no mask) take no screenshot while that panel is open: the
evidence is a text read of `pair-countdown` and the device list, or a
screenshot after Close. A masked capture of the open panel is for a runner
that can mask only.

**Masking.** No image may show a pairing code: not a screenshot, a video
frame, a trace's screen or an Atlas page (one exception below). Every
capture taken while a code can be on screen masks it before the file is
written anywhere: an opaque box over the "Pairing code" field on the pairing
screen (`label=Pairing code`) whenever it holds text, and in Settings →
Devices over `pair-url`, `pair-code-display` and the QR in
`pair-link-panel`. Mask at capture (Playwright's screenshot `mask` option
with those locators), or black out those boxes from their bounding boxes
before the image is saved or posted; never keep or post an unmasked
original. A capture that cannot mask is not taken while a code is on screen:
act.mjs by hand has no mask, e2e's `app.screenshot(label)` takes no mask
option and masks secure fields only, and `--video` masks nothing. The one
case where an unmasked capture can exist is the e2e runner's own: its
automatic screenshot (and a `--video` recording) of a pairing attempt that
fails after the fill, and CI's `e2e-report-<run attempt>-<platform>`
artifacts, which upload `.e2e/results`. Such a capture holds only a dead
code from a throwaway instance, and is never posted, uploaded, re-shared or used for the Atlas.
The pairing screen is still shot, its code box masked, where a masked
capture is available.

- **e2e.** `tests/e2e/auth.setup.e2e.ts` fills the `pairing-code` secret
  (`secrets.get("pairing-code")`) into the field and saves the session
  `learner`; a test that declares `{ session: "learner" }` starts signed in.
  The secret mints a fresh one-time code in the instance's data folder (what
  `npm run pair` does) each time it is filled. Take no `app.screenshot`
  between the fill and Pair. The runner's screenshot of a failed attempt and
  a `--video` recording capture the field as it is: no `--video` on a run
  with a pairing test or any signed-in test (a test with
  `{ session: "learner" }` runs `auth.setup` first, even selected alone), and
  never post or upload the failure screenshot of `auth.setup` or a pairing
  test. CI's `e2e-report-<run attempt>-<platform>` artifacts upload all of
  `.e2e/results`, so they can hold one: that code belonged to a throwaway
  instance on a CI runner that is gone and signs nothing in, but never re-post
  the image; link the run.
- **Live over MCP.** In a plain session, go to `/pair`, call `type_secret`
  with the secret name `pairing-code` into the "Pairing code" field, then tap
  Pair. Or `open_session {test: "tests/e2e/pairing.e2e.ts:<line>"}` with the
  line of the `test(` call "a code typed on the pairing screen signs the
  browser in": it runs that test and hands you the session signed in. Sign in
  in a fresh session, with no `screenshot` or recording until signed in:
  `screenshot` masks secure fields only, and once a session has taken one,
  later action results (`type_secret`'s too) carry a fresh one.
- **By hand**: see jeb's container.

## Starting states

A flow file's "Starts as" uses these words. A qualifier after them, after
";" or in parentheses, narrows the data and names its own Setup step or
scenario rule. Every instance a flow needs (a fresh one, a second port, a
failing model) is planned in Setup: none can start after the first Act step.

- **paired**: on a browser flow, the shared browser is signed in to this
  instance (Sign in, above): it holds the cookie `lh_session_<port>`
  (`src/server/auth.ts`). On a native (curl) flow, the client holds a bearer
  from `POST /oauth/token`, kept in a file (Act and screenshots, in jeb's
  container).
- **not paired**: no session cookie for this instance in the browser, and no
  bearer.
- **empty**: the data folder as `tests/e2e/support/serve.ts` leaves it: the
  fake model connected as the custom endpoint and the strong, cheap and vision
  slots set, and no sessions, folders, sources or graph nodes. Home shows
  "Knowledge graph" and "Nothing mapped yet. Start a session to begin learning."; the sidebar
  "No sessions yet.". A folder an earlier flow used still counts as empty
  when no earlier flow made a record of the kind this flow reads; otherwise
  start a fresh instance.
- **with data**: at least one teaching session, made through the UI: open
  `/chat/new`, send a fresh goal (Targets) with no rule word in it (not
  `hang`, `slow` or `math`, which have rules of their own), wait for
  `/chat/chat_` in the URL and the question "zz-e2e: which colour of sunlight
  scatters most in air?" in `question-dock` (teach.json `probe-reads-fixture`,
  then `probe-asks-question`). The session ends with that question open,
  and the question dock takes the composer's place while it is open
  (`components/chat.tsx`): a flow's next turn in that session is its answer.
- **Shared state** carries over too: the shared browser keeps localStorage
  (`lh:keymap`, `lh:session-kind-filter` and the like), and the instance
  keeps its settings (Free recall in Agent, a model pin, a switch). A flow
  that changes state a later flow reads puts it back before it ends, or its
  "Starts as" says **an instance of its own**: Setup starts one more instance
  on a port of its own (Setup by hand, steps 1-4, with that port), the browser
  signs in to it, and only that flow runs there. localStorage is per origin
  and the session cookie per port (`lh_session_<port>`), so nothing it
  changes reaches another flow.

## Doctor

Run these first, and again whenever anything looks off:

```bash
npx e2e list                                   # config loads, every test listed; starts nothing
npx e2e run tests/e2e/pairing.e2e.ts --retries 0   # the app boots, pairing works, a signed-in landmark renders
```

Exit `0` on both means the app starts, the engine runs, and sign-in works.
`auth.setup.e2e.ts` is not the doctor: a setup file alone selects no test.

## Drive

**Scripted.** Write or extend a test under `tests/e2e/` for each flow the
change touches (topic `writing-tests`), run only it
(`npx e2e run tests/e2e/<feature>.e2e.ts:<line> --retries 0 --trace on`),
then the whole suite (`npx e2e run --exclude-tag agent`; add the agent tests
when the change reaches what they drive). Stable handles here are
`data-testid` (`composer`, `question-dock`, `session-row`, `settings-entry`,
`stats-model`), roles and accessible names. Question options are radios
named with their letter badge ("A Blue"), so match them with a RegExp. The
composer's text box is a contenteditable `role="textbox"` inside the
`composer` form: `getByTestId("composer").getByRole("textbox")` in a test,
the composer (Targets) with act.mjs; `placeholder=` never matches it.

**Live.** `npx e2e mcp` is registered in `.mcp.json` and `.codex/config.toml`.
`open_session` starts the same isolated instance; `observe`, `locate` before
you write a locator, then copy each action's `Test line:` into the test
(topic `mcp`). To get a signed-in page, see Sign in. A setup file alone
cannot be opened this way (`NO_TESTS`).

**By hand.** A separate verifier drives each flow itself, as a learner or a
native client would: see jeb's container. The e2e suite is the builder's
scripted proof and CI's net, not that verifier's Act.

**Agent steps.** `agent.act`, `agent.assert`, `agent.waitFor`,
`agent.extract` and `e2e explore` run on Codex over ACP, on Codex's own
default model; `agent.waitFor` and `agent.extract` are answered in a second
Codex session with no tools. Codex needs `codex login` once per machine
(only the user can do it). `--agent claude` runs them on Claude Code
(`sonnet`) instead, signed in with `claude`. Prefer a locator wait over
`agent.waitFor` in tests: CI has no agent login. Tests with agent steps carry
the tag `agent`. Pair every `agent.act`
with a `screen` check so its recording can replay from `.e2e/cache/`, which
stays on this machine.

**The fake model.** It never judges content. A change to prompts, tool
schemas or provider code needs a real-model look: start a live session and
set a real model in Settings, or add a scenario rule that calls the changed
tool with the new input (and one that fails, `POST <fakeControl>/__fake/fail?mode=http500|broken-stream|hang`,
`fakeControl` from state.json). A fail mode stays on until a call with
`mode=none` resets it, and by hand it can be set only in Setup: drive a
failing-model path with a scripted e2e test, or by hand on a second instance
(jeb's container); otherwise it is NOT DRIVEN, with the reason.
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

### Targets

The targets of act.mjs and of the flow files. A target is a Playwright
selector (`role=button[name="Save"]`, `text=...`, CSS, chained with ` >> `),
or a shorthand `label=`, `placeholder=`, `alt=`, `testid=` that takes the
WHOLE rest of the target as its value. A shorthand cannot be chained:
`testid=composer >> role=textbox` looks for a test id named
"composer >> role=textbox"; chain from a test id with
`[data-testid="composer"] >> role=textbox`. act.mjs uses the first match, so
an ambiguous target silently hits the first one. In a flow file, a bare id
in a code span inside the parentheses right after a UI element, as in
"Graph in its nav (`settings-nav-graph`)", means `testid=` that id; a code
span that holds a selector or a shorthand is a full act.mjs target. Any other
code span (a goal word such as `zz-e2e`, a model id such as `e2e-cheap`, a
storage key such as `lh:keymap`) is not a target.

Named targets the flow files use:

- **the composer**: `[data-testid="composer"] >> role=textbox`, the text box
  on `/chat/new` and in a session.
- **a fresh goal**: a goal text that holds `zz-e2e` (plus the word the flow
  names, such as `hang`) and that no earlier step has sent to this instance
  (why: the Gotchas of [features/teaching-session.md](features/teaching-session.md)).
- **send a fresh goal**: type a fresh goal in the composer, then press Enter.
- **a row's menu**: click the row so it has focus, then press Shift+F10. A
  session row is `[data-testid="session-rows"] [data-session-id="<id>"]`; a
  folder row is `[data-testid="session-rows"] >> role=button[name="Collapse folder <name>"]`
  ("Expand folder <name>" when it is shut); the prefix keeps it off the
  chain table's folder buttons, which share the name.
- **close Settings**: press `settings-close`. Esc in a field only blurs it,
  so Settings stays open; Enter commits a field.

**Wait after open.** `open` and `reload` return at domcontentloaded, before
React hydrates, and a page shows no sign when it is ready. A fill before
hydration leaves React's state empty (on `/pair`, Pair stays disabled), the
same value filled again is no change to React, and state a page applies in
an effect (a stored filter, say) is not on screen yet. On any page, `wait 3000`
after every `open` or `reload` before any other act or check (a fill, a
click, a screenshot, a text read); when a flow names a text to wait for,
wait for that text as well.

**What act.mjs cannot do**: drag, right-click, a positioned click (a node on
the graph canvas), a directory upload, or run page JavaScript. A context menu
opens with Shift+F10 on the focused element. A button that opens a native
file picker means `upload` into its file input. A step that needs anything
else on this list cannot be driven by hand; the registry records that.

## A pass has five layers

A flow passes only when all five hold. Each is read, never made true.

1. **Completion.** The flow ends where the spec says: the page, the
   landmark, the reply (`/chat/<id>` with the tutor's question in
   `question-dock`, the session row in the sidebar, the setting saved), or
   for an API flow the status and body the spec names.
2. **Visual.** A browser flow has a screenshot of each step, taken on
   purpose: by hand, the shots of jeb's container; in e2e,
   `app.screenshot("<name>")` at each step that matters (a passing run's
   trace is not a screenshot per step). An HTTP API flow has instead the
   request and response (status, headers, body), or the stream's frames,
   captured exactly apart from redacted values (a code, a token; jeb's
   container says how). No unmasked capture of a pairing code (Sign in,
   Masking).
3. **State.** The stored records and the fake model's request log, in the
   instance's folder, `$TMPDIR/learnharness-e2e/<port>/`, whose `state.json`
   names them: `data/chats/<id>.json` (the id is in the `/chat/<id>` URL;
   `storedChat(state, id)`, polled: it is written after the screen updates),
   `data/settings.json`, and `model-requests.jsonl` (the `modelLog`: one JSON
   line per request with `n`, `rule`, `request`, `reply`). The requests the
   flow's goal sent (`sessionRequests(state, goal)` or `modelRequests(state)`
   in a test, the goal's lines by hand) each carry the rule you expected.
   Exactly: a tool result equals its file byte for byte, not "contains".
4. **No incidental defects.** No unexpected console error or page error, no
   unexpected failed request, no unexpected error in the app log on the way:
   the browser console (`trace.md` in e2e, `act.mjs console` by hand) and the
   app log (`.e2e/logs/app.log` in e2e, serve.ts's output file by hand). A
   passing test keeps no trace by default, so an e2e run that proves this
   layer runs with `--trace on` (the trace's text masks secrets). By
   hand, `act.mjs console` reads console messages and page errors only, and
   the app log shows server-side errors: a failed client-side request that
   logs neither is not visible, so the handover names it unchecked.

   A failed request (any 4xx or 5xx, or no response received) is a defect
   unless it is expected, matched on its method, its exact path, its status
   and the step that sends it. A 3xx is judged by the flow's spec. Only the
   skill's own lists make one expected: the lists below (pairing, stt, client
   protocol), the Requests sections of the feature files, and what the flow's
   feature file, shipped spec or linked `Spec:` issue names by method, path,
   status and step (for example [features/session-list.md](features/session-list.md):
   the verifier's own read of the deleted session's record answers 404). A
   refusal the shipped spec or the `Spec:` issue names that way is expected at
   that step even when the feature file does not repeat it (`DELETE
   /api/chats/<id>` of a running session answers 409, per
   [docs/specs/polish-first-load.md](../../../docs/specs/polish-first-load.md));
   matching stays strict. Nothing else is expected: not a 401 or 404 on
   another path, not the same status on a listed path at another step, and
   never a request to a route that does not exist (find the route in `app/` or
   `src/server/` when a path is new to you). Any 401 that is not on the list is
   a defect.

   A request the client itself cancelled (an `AbortController`, a navigation,
   a closed stream) is not a failed request when the verifier can see at that
   step that the client cancelled it. The delete's abort is narrow:
   `components/session-deletion.ts` `beginDelete` aborts only the session's
   reads registered through `registerSessionRead`; its other reads wait on
   `sessionReadHold` for the delete's outcome instead of being aborted by it,
   so one of them that goes missing is a defect. A missing response with no
   such explanation is a defect.

   - `POST /api/auth/browser-session` answering 401, sent by the pairing
     screen when it holds a wrong, expired or used code and only then, at one
     of three steps: the Pair button with a typed code; the automatic post on
     load of a link (`?token=` or `#token=` on any URL, and a `#chat=`
     handoff on `/pair`; signed out, so the session check found no session); the confirm
     dialog's accept button, which posts with `replace: true`. The refusal text
     on the screen goes with it ([features/pairing.md](features/pairing.md)).
     The same request answering 200 is a valid code. A 409 on it is expected
     only in a flow that deliberately signs the browser in from another tab
     after the screen last looked, at the POST: between a link's session check
     and its POST (the race), or before Pair is clicked on a signed-out tab
     showing the pairing form that made no session check (`/chat/new`) or whose
     check is stale. There the POST carries the new cookie and answers 409
     `already_signed_in`. On a plain link or a typed code the screen then asks
     before replacing; on a `#chat=` handoff it opens the chat, with no dialog.
     The spec decides 200 or 409
     ([docs/specs/login-pairing.md](../../../docs/specs/login-pairing.md)). In
     any other step it is a defect: a plain link on `/pair` in a signed-in
     browser stops at the confirm dialog and posts nothing, Cancel never posts,
     and accept sends `replace: true`, which skips the 409. A signed-in browser
     on any other URL mounts no pairing screen, so a token there sends no
     session GET, shows no dialog and posts nothing.
   - `GET /api/stt/token` answering 503 with no Deepgram key, sent by the
     dictation hook (`components/dictation.tsx`), not only by the dictation
     button: one GET per mount of a component that uses it (the home page, the
     new-session page, a chat, a plugin composer) in production, two under
     `next dev` (StrictMode runs the mount effect twice); and at a dictation
     start, up to two: the mint (the failed mount left none cached) and, when
     the failed start ends, the cleanup's refresh. Only at those steps: never
     on `/pair` or any signed-out page, where no dictation hook is mounted.
   - The client protocol's expected 401, 404, 409, 426 and, on a reused code,
     400 `invalid_grant`, each listed by method, path, status and step in the
     Requests section of [features/client-protocol.md](features/client-protocol.md).
     They apply only to a flow that drives that API; no blanket exemption.
     Those drives use Node `fetch`, so neither the browser console nor a trace
     shows them. Running `tests/e2e/client-protocol.e2e.ts` checks the statuses
     it asserts, the reused code only as a 4xx; the exact 400 is the server's
     (`src/server/auth-routes.ts`), so it needs a redacted capture of that
     exchange, otherwise the handover names it unchecked. A by-hand curl drive
     is judged against the spec
     ([docs/specs/client-protocol.md](../../../docs/specs/client-protocol.md)),
     not this table.

   The fake model's fallback reply and "Updates unavailable" are not requests
   ([shims.md](shims.md), `e2e.config.ts`).

   The pairing screen sends exactly one `GET /api/auth/session` per load of
   `/pair`, a link's included (a token link on `/pair` returns early from the
   load effect: still one GET in total), none after, and none on another
   signed-out page unless a link is on it, which adds that one; a signed-in
   page other than `/pair` mounts no pairing screen, link or not
   ([features/pairing.md](features/pairing.md)); it must answer 200, so any
   other status is a defect. A by-hand run cannot see a successful request
   through `act.mjs console` or the app log: unless a test or a request capture
   observed the pairing screen's traffic, the handover names successful
   requests unchecked. The link rows above apply only to a link drive: NOT
   DRIVEN by hand (Sign in), and driven only by a test or a runner that keeps
   the code out of every artifact.

   `act.mjs console` shows a request's status and URL but no method and no
   sending step. A line whose path and status match no entry of the expected
   lists above, at any method or step, is a defect: report it, no capture
   needed. A line whose path and status match an entry but whose method or step
   cannot be established is not accepted: ask for a request capture, or name it
   unchecked in the handover.

   Before you start a flow, write down the requests its steps should send. The
   written list covers requests that do not fail and exempts nothing: a failed
   request on it but on no expected list above is a defect, and so is any
   request in the console or log that is on neither, even when it looks like
   noise.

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
or log lines). The Slack thread is told, with the issue's link.

- Every defect gets exactly one issue, filed by one party, except a security
  finding (below) and a defect the user names as already known and not wanted
  filed, which is named in the thread instead. The verifier writes it in its
  verdict's Defects section, and whoever posts the verdict files the issue (or
  links the one already filed for the same defect) and names it in the thread.
  A verifier that posts its own verdict does both. A defect found while
  verifying, from the running app or from reading the diff, goes into the same
  Defects section. A verify-only ask is not one of the exceptions: the user did
  not ask for an issue, and the issue is still filed.
- A security finding (what [SECURITY.md](../../../SECURITY.md) scopes: a way
  to read, change or send the user's data or keys) never becomes a `Defect:`
  issue, a PR comment or an attachment. Whoever posts the verdict reports it
  through SECURITY.md's private reporting, and the handover, the PR and the
  thread say only that one was reported privately, with no details. A finding
  in the change still fails the flow.
- A defect in the change fails the change's flow: the verdict for that flow is
  FAIL, never PASS with the defect listed beside it. A defect counts as in the
  change unless the verifier shows otherwise: it repeats the same drive at the
  base commit (a `main` worktree) and captures the same defect there, with
  that evidence in the verdict. The base instance is provisioned in Setup (a
  second port, a `main` worktree the builder built before the verifier
  starts; Setup by hand, below) when the run has any doubt: a by-hand verifier
  cannot set one up after its first Act step. Anything it cannot show on
  `main` counts as in the change, and so does a request the diff adds that the
  spec does not name; when no base instance was run, the handover says the
  baseline was not run. Only a defect shown on `main` is filed without failing
  the flow.
- An empty Defects section says that every console line and log line the run
  observed, and every request a test or capture observed, was matched against
  layer 4's lists, and that a line matching no entry is a defect, so none is
  left. What the run could not observe (a by-hand run sees no failed request
  that logs neither, and no successful request) and a console line whose method
  or step could not be established are named as unchecked in the handover.

## Evidence

The evidence is about one commit: the PR's head. The handover is a PR comment
whose first line is `Verification handover for <head SHA>`. It names the
verifier (and the fallback, when one ran), the Setup commands (every command
in `setup.log`, in order) and, from a verifier's verdict, its `Browser block:`
line. Then each flow: PASS, FAIL or NOT DRIVEN, its test or steps, and its
evidence links (screenshots, request and response captures, log or console
lines, record excerpts). It lists every surface not driven and why, from
[shims.md](shims.md). The screenshots go into the Slack thread too. A push
after it makes the evidence old: verify the new head again.

Every e2e run writes `.e2e/report.json`; a failed test gets
`.e2e/results/<test>/trace.md` (steps, app log, screen at failure,
screenshots). `--trace on` keeps a trace for passing tests too, `--video`
records each attempt (not on a run with a pairing or signed-in test: Sign in),
`app.screenshot("<name>")` saves a named frame. The next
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
`e2e-report-<run attempt>-linux-x64` artifact (`results/<test>/`) and commit that. Never
update a baseline to make an unexplained diff pass. Only Linux baselines
exist, so CI's macOS and Windows legs exclude `visual`: on a Mac, run with
`--exclude-tag visual` (or `agent,visual`) or leave the missing-baseline
failure out of the verdict.

CI runs the suite on the standalone build of each OS
(`.github/workflows/ci.yml`, jobs Standalone (linux-x64), (mac-arm64) and
(windows-x64)): `npx e2e run --exclude-tag agent --retries 1` on Linux, with
`agent,visual` excluded on macOS and Windows. A test that fails and then passes
on its retry is flaky: its leg stays green, and the PR comment lists it. A test
that fails twice fails the leg. Each leg writes its results to its job summary
(`@e2e-dev/github`, with no token), uploads `.e2e/report.json`, `junit.xml`,
`ctrf.json` and `results/` as the `e2e-report-<run attempt>-<platform>` artifact and
`summary.md` and `ctrf.json` as `e2e-summary-<run attempt>-<platform>`. The
`e2e comment` workflow (`.github/workflows/e2e-comment.yml`, run from the
default branch after CI, the only place with `pull-requests: write`) posts one
PR comment under a header built from GitHub's own metadata: the flaky tests
from each leg's `ctrf.json`, then each leg's summary, each from the attempt
that leg last ran on (after a re-run of failed jobs, the legs that passed
keep their earlier attempt's). It runs no PR code, never
fails its run, and skips fork, Dependabot and cancelled runs.
CI is a backstop, not the proof: it never runs agent steps.

## jeb's container

jeb verifies studenify in its own container: Ubuntu 26.04 LTS, Node 26 LTS,
4 CPUs, 8 GiB of memory, 1 GiB of `/dev/shm`, a 90-minute turn. Read each:
`/etc/os-release`, `node --version`, `nproc` (or `/sys/fs/cgroup/cpu.max`),
`/sys/fs/cgroup/memory.max`, `df -h /dev/shm`. A repo skill under `~/work`
does not load there: the verifier reads this file.

- `next build` fills the 8 GiB limit (page cache included) and reclaims
  (`memory.events` counts `max`) without an OOM kill: run nothing else heavy
  beside a build. Read memory from the cgroup
  (`/sys/fs/cgroup/memory.current`, `memory.events`): `/usr/bin/time`'s max
  RSS misses the server and Chromium.
- On Ubuntu 26.04 the `visual` test matches CI's Linux baseline. A thread on
  an older container (Debian 12 and Node 22; `node --version` tells) fails it:
  there, exclude `agent,visual` and say so in the handover.
- The `agent` tests run on Codex, the default agent in `e2e.config.ts`, which
  the container has signed in when `~/.codex/auth.json` exists: run them there
  (`--tag agent`) when the change reaches what they drive. CI is where they
  never run. Without that file they are not driven, and the handover says so
  (shims.md).

**The cold sequence**: CI's Linux one, with `--retries 0` for CI's
`--retries 1` and the `list` reporter only (CI adds `junit,markdown,ctrf`):

```bash
npm ci && npm run plugins:setup && npm run build && node scripts/build-server.mjs \
  && LH_E2E_SERVER=standalone E2E_TELEMETRY_DISABLED=1 npx e2e run --exclude-tag agent --retries 0 --max-failures 3 --reporter list
```

Standalone is the fast path; it needs `node scripts/build-server.mjs` after
the build.

**The verifier**, separate from the builder, drives the flows by hand. What it
must act on:

- **Setup** runs each command as `node ~/.agent/verify.mjs setup '<command>'`,
  logged in `setup.log`, and only until the first Act step, which ends Setup
  for good. The command is single-quoted, so the commands below quote with `"`.
- **Act** on a browser flow goes only through `node ~/.agent/act.mjs` (its
  commands include open, click, fill, type, press, screenshot, text and
  console; with no arguments it lists them); an HTTP API flow acts with
  `curl` (Act and screenshots, below). No page JavaScript, anywhere. Every
  Act step is refused while the checkout's tracked files differ from the
  commit: `npm ci` (never `npm install`) and a standalone build leave them as
  they are, and `npm run plugins:setup`, which regenerates the tracked
  `plugins/*/.sdk/package.json`, does too when the committed manifest is
  current (CI checks that). When act.mjs refuses a step, `git status --short`
  names the file.
- It writes only in its own home, `/tmp`, the checkout and its evidence
  folders. Ports 8080 and 9222 are the browser's: run the app on another
  port, such as 3100.

**Setup by hand.** From the checkout root, after the build, one Setup command
per line, in this order:

```bash
# 1. the port answers nothing (curl exits 7 when nothing listens)
curl -s -o /dev/null --max-time 5 http://127.0.0.1:3100/; test $? -eq 7
# 2. start the instance in a session of its own (setup ends a command's background jobs, nohup's too), its output to a file, its pid to another
setsid env LH_E2E_SERVER=standalone node tests/e2e/support/serve.ts 3100 > /tmp/lh-3100.log 2>&1 < /dev/null & echo $! > /tmp/lh-3100.pid
# 3. wait for serve.ts's own line or its exit, and succeed only on "serve: ready" (health answers before seeding ends)
for i in $(seq 240); do grep -q "^serve: " /tmp/lh-3100.log && break; kill -0 "$(< /tmp/lh-3100.pid)" 2>/dev/null || break; sleep 1; done; grep -q "^serve: ready" /tmp/lh-3100.log
# 4. mint a pairing code into its data folder, into a file, printing nothing
(umask 077; LH_DATA_DIR=${TMPDIR:-/tmp}/learnharness-e2e/3100/data node scripts/pair.ts | sed -n "s/^Code: \([^ ]*\) .*/\1/p" > /tmp/lh-pair-code-3100); test -s /tmp/lh-pair-code-3100
```

**The base instance** (the `main` worktree for the baseline, Defects) is a
second instance on port 3101. The builder makes and builds the worktree
before the verifier starts, after the checkout's build and never beside it,
from the checkout root:

```bash
# b1. a worktree of main under ~/work, never /tmp (a checkout under /tmp stops the verifier)
git fetch origin main && git worktree add --detach ~/work/studenify-main origin/main
# b2. build it as the checkout was built
cd ~/work/studenify-main && npm ci && npm run plugins:setup && npm run build && node scripts/build-server.mjs
```

Setup then runs steps 1-4 for it, with the same `serve.ts` commands, from the
worktree, and its own port, log, pid and pairing code file:

```bash
# 1. its port answers nothing
curl -s -o /dev/null --max-time 5 http://127.0.0.1:3101/; test $? -eq 7
# 2. start it in a session of its own, its output and pid to files of its own
setsid env LH_E2E_SERVER=standalone node ~/work/studenify-main/tests/e2e/support/serve.ts 3101 > /tmp/lh-3101.log 2>&1 < /dev/null & echo $! > /tmp/lh-3101.pid
# 3. wait for its "serve: ready"
for i in $(seq 240); do grep -q "^serve: " /tmp/lh-3101.log && break; kill -0 "$(< /tmp/lh-3101.pid)" 2>/dev/null || break; sleep 1; done; grep -q "^serve: ready" /tmp/lh-3101.log
# 4. mint its pairing code into its own file, last, printing nothing
(umask 077; LH_DATA_DIR=${TMPDIR:-/tmp}/learnharness-e2e/3101/data node ~/work/studenify-main/scripts/pair.ts | sed -n "s/^Code: \([^ ]*\) .*/\1/p" > /tmp/lh-pair-code-3101); test -s /tmp/lh-pair-code-3101
```

If step 1 fails, something holds the port (a run stopped midway can leave
its app, named `next-server`): use another port in every command and say so
in the handover. If step 3 fails, read the whole log: a `serve: ` line says
why when there is one, but a throw before it (in `startFakeModel`, say)
leaves only a stack trace. Mint every code last, one per sign-in: a code
works once and expires in 5 minutes, and none can be minted once Setup ends,
so with no usable code (spent, expired or never minted) a flow that needs
sign-in is NOT DRIVEN, with the reason. A failing-model flow gets an
instance of its own on another port, its fake model set to fail (The fake
model, under Drive): run steps 1-3 for every instance, then the fail POST,
then every instance's step 4. Sign in to every instance straight after Setup,
before driving any flow. State is in
`${TMPDIR:-/tmp}/learnharness-e2e/3100/state.json`, the app log in
`/tmp/lh-3100.log`; the base instance's are the same with 3101, and it signs in
(Sign in, below) from `/tmp/lh-pair-code-3101`.

**Sign in**, right after Setup, taking no screenshot between the fill and the
signed-in landmark:

```bash
node ~/.agent/act.mjs open http://127.0.0.1:3100/ --shot <shots>/01-pairing-signed-out.png
node ~/.agent/act.mjs wait 3000
node ~/.agent/act.mjs fill 'label=Pairing code' "$(< /tmp/lh-pair-code-3100)"
node ~/.agent/act.mjs click 'role=button[name="Pair"]'
node ~/.agent/act.mjs text testid=settings-entry
node ~/.agent/act.mjs screenshot <shots>/02-pairing-signed-in.png
```

`"$(< file)"` keeps the code out of the command's text (setup.log, the
transcript). It is still in act.mjs's argv for the moment the fill runs, and
the live view shows the field between the fill and the Pair click: the code
is one-time, Pair spends it at once, the instance listens on loopback only,
and the verifier runs in its own sandbox. The fill and the Pair click carry
no `--shot`; the screenshot after the signed-in landmark is their evidence.
The field is `label=Pairing code` (`pair-code`), the button
`role=button[name="Pair"]` (`pair-submit`; `components/pair-screen.tsx`).
The `wait 3000` is Wait after open (Targets). Never `type` into the code
field: it appends, and a too-long code is a 401. If the Pair click times out
(Pair stays disabled) or `pair-error` shows, follow Sign-in retry, below.
One pairing signs the shared browser in to that instance for the whole run
(the session cookie is named after the port).

### Sign-in retry

When the Pair click times out (Pair stays disabled) or `pair-error` shows
(any 401: invalid, used and expired codes look the same):

1. `fill 'label=Pairing code' ''`, fill again from the same file and press
   Pair once more. A failed claim does not spend the code (only a success
   marks it used, `selfhost/src/auth-store.ts`), and it lives 5 minutes;
   codes are minted only in Setup, so a retry reuses the same file.
2. If that fails too, `reload`, `wait 3000` and retry once
   (`tests/e2e/support/pair.ts` refills up to 5 times).
3. If that fails too, clear the field before any screenshot. If the code was
   fresh, pairing was driven and failed: report it FAIL, and the flows it
   blocks NOT DRIVEN, with the reason.

A retry that succeeds only unblocks the later flows. In `pairing.enter-code`,
where pairing is the flow under test, a first try that fails is a FAIL even
when the retry signs in. A failed try whose request layer 4 does not expect
(a 5xx, say) is still a defect, reported as layer 4 says.

### Act and stop

**Act and screenshots.** Drive each flow as a learner would (Setup, Act,
Check). Screenshots go by full path into the attempt's `shots/` folder
(`<shots>` above), named `NN-<flow>-<step>.png`; a relative path lands in the
checkout and is lost. The verdict's `Evidence:` line names the folder. An
HTTP API flow sends its client's requests with `curl`, any code or token read
from a file, never typed, so the transcript never holds it
(`-H @<headers-file>`, and `-o <file>` for a response that carries one; a
native client's `POST /oauth/token` sends
`--data-urlencode subject_token@<file>` with
`grant_type=urn:ietf:params:oauth:grant-type:token-exchange` and
`subject_token_type=urn:learnharness:params:oauth:token-type:pairing-code`,
as [login-pairing.md](../../../docs/specs/login-pairing.md) Native token
exchange says), and saves each request and response (or the stream's frames) as a
text file in `shots/`, exact apart from the code and token, which it leaves
out. Check reads the console with `act.mjs console`.

**Stop.** Signal serve.ts by the pid its state.json names
(`kill "$(jq -r .pid ${TMPDIR:-/tmp}/learnharness-e2e/3100/state.json)"`); it
takes the app's process group and the fake model down with it. The app
takes a moment to exit: before a new run on that port, step 1 must pass
again. The instance folder stays until the next start on that port wipes it.

## Bug bash

Follow topic `bug-bash`. Explorers run on Codex: pass `--agent explore`
(the config's Codex agent with the fake model's notes and `maxSteps: 40,
maxModelCalls: 40`), or give each posture an agents entry of its own in the
bug-bash config. An entry with an `executor` rejects `system`
(`INVALID_CONFIG`), so the posture's prompt goes in the executor, not beside
it as the topic's config shows:

```ts
skeptic: { ...base.agents.explore, executor: codex({ system: "Distrust every number, date, count and claim on screen; cross-check each against every other place it appears." }) },
```

Each explorer is a Codex session on the owner's login, so ask before a large
fan-out. Here: explore a standalone build
(`LH_E2E_SERVER=standalone`); port `0` already gives each explorer its own
app, so no `reuseExisting`. Write an untracked `e2e.bugbash.config.ts` that
spreads `e2e.config.ts` and gives its agents this context: "The local app has no provider key and its model is a
scripted fake that only follows tests/e2e/support/scenarios/teach.json: a
goal containing zz-e2e gets two file reads, one question and an
acknowledgement; anything else gets 'zz-e2e fallback reply.' Not bugs: that
fallback reply, and 'Updates unavailable' in the sidebar footer. A GET
/api/stt/token 503 (no dictation key) is expected only when a composer that
uses the dictation hook mounts or when dictation starts, never on /pair or a
signed-out page." Charters come from the feature
map (`features/`); every charter there starts signed in, so pass
`--session learner` and raise `--max-steps` and `--timeout` (defaults 8 steps,
10 minutes). Output goes to `.e2e/bugbash/<slug>` (gitignored). A finding is a
bug only once a repro test, `tests/e2e/bugbash/<slug>.e2e.ts` tagged
`bugbash`, fails on the reported defect. Commit only repros of confirmed bugs;
once the bug is fixed, drop the tag and keep the test as a regression.

## Cleanup

The runner stops the app it started, and `close_session` stops the one an
MCP session started; serve.ts takes the fake model down with it. By hand,
see Stop in jeb's container. In every mode, never kill by process name.
Cleanup never removes `.e2e/proof/` or `.e2e/report.json`.

## Helpers

- `tests/e2e/support/serve.ts`: the launcher above.
- `tests/e2e/support/instance.ts`: `instance(app.baseUrl)`, `modelRequests`, `sessionRequests`, `storedChat`, `pairingCode`.
- `tests/e2e/support/fake-model.ts`: the scripted model; its `Scenario`, `Rule` and `Reply` types are the scenario format.
- `scripts/pair.ts`: mints a pairing code (`LH_DATA_DIR` picks the data folder).
