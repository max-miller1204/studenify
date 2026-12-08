# Pairing and sign-in

## Sub-features

- A signed-out page request is rewritten to the pairing screen (`proxy.ts`). Public paths (`/pair`, `/api/health`, `/api/auth/session`, `/api/auth/browser-session`, `/oauth/token`, the server-info path) answer without a login; every other API route answers 401 signed out.
- A pairing link (`/pair#token=<code>`) signs the browser in without typing.
- A code typed on the pairing screen signs the browser in; a wrong one shows an error.
- A link opened in a browser that is already signed in asks before it replaces the session.

## How to get to it (user POV)

Open any page signed out, or a link from `npm run pair`, `lh pair`, or Settings → Devices → Create pairing link.

## Driving it with e2e

`tests/e2e/pairing.e2e.ts` (signed out) and `tests/e2e/auth.setup.e2e.ts` (the `learner` session every signed-in test uses). Both fill the `pairing-code` secret (`e2e.config.ts`, `tests/e2e/support/instance.ts`), which mints a one-time code with `createPairingLink` (`selfhost/src/auth-store.ts`, the function `npm run pair` calls) in the instance's data folder, so the code stays out of `report.json` and traces. Locators: the heading "Pair this device", the textbox "Pairing code", the button "Pair", `pair-error`, and `settings-entry` as the signed-in landmark. No test opens `/pair#token=<code>`: a link puts the code in the URL, which reports record.

## Proof

After pairing, the sidebar footer's Settings button shows and the page is the home graph. A refused code leaves the pairing screen with `pair-error` visible and no session.

## Requests

The pairing screen sends these and no others (`components/pair-screen.tsx`, `lib/browser-pair-handoff.ts`). A signed-out load of any page other than `/pair` shows the screen and sends nothing of its own.

- On load of `/pair`, exactly one `GET /api/auth/session`, answering 200, and none after. A by-hand run cannot see it through `act.mjs console` or the app log: unless a test or request capture observed the screen's traffic, the handover names successful requests unchecked.
- On Pair with a typed code, `POST /api/auth/browser-session`: 200 for a valid code, 401 for a wrong, expired or used one.
- With a `/pair#token=<code>` link (any URL carrying the token), signed out: `GET /api/auth/session` answering 200 with `authenticated: false`, then, on load and with no click, `POST /api/auth/browser-session`: 200 for a valid code, 401 for a bad one, with the same refusal text on the screen. A `#chat=<id>` handoff link does the same two requests.
- A plain link opened in a signed-in browser: one `GET /api/auth/session`, then the confirm dialog and no POST. Cancel never posts. Accept posts `{ credential, replace: true }`: 200 for a valid code, 401 for a bad one. The dialog also shows when the session check itself fails, which is a defect on that request.
- A `#chat=<id>` handoff link opened in a signed-in browser: one `GET /api/auth/session`, then the target chat opens with no dialog and no POST.

The expected 401s are the POST's, at three steps: the Pair button, the link's automatic post on load, and the confirm dialog's accept. A 409 on the POST is expected only in a flow that deliberately signs the browser in from another tab between the session check and the POST (the race), with 200 or 409 as `docs/specs/login-pairing.md` says. It is a defect in an ordinary signed-in link step and with `replace: true`. A typed code on `/pair` in a signed-in browser is redirected away by the session check. The link rows can be driven only by a test or charter that opens a link and keeps the code out of artifacts (the URL redacted); otherwise they are NOT DRIVEN. The skill forbids opening one by hand, and no test does today.

Any other request from the screen, or any other failure, is a defect.

## Charters

```
pair-edge|web|fuzzer|Starting signed out at /pair, enter the pairing code empty, with spaces, lowercase, with the dashes missing, and 300 characters long; report any input that signs in when it should not, or an error that is missing or misleading
pair-relink|web|default|Signed in (--session learner), open /pair and then a fresh pairing link, only where the runner keeps the link's code out of artifacts (else NOT DRIVEN); report a session replaced without asking or a confirm dialog whose Cancel still signs in
```

## Gotchas

- A pairing code is one-time: each fill of the `pairing-code` secret mints a fresh one.
- The session cookie is named after the port (`lh_session_<port>`), so a session from another run never applies.
