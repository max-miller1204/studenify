# Pairing and sign-in

## Sub-features

- A signed-out page request is rewritten to the pairing screen (`proxy.ts`). Public paths (`/pair`, `/api/health`, `/api/auth/session`, `/api/auth/browser-session`, `/oauth/token`, the server-info path) answer without a login; every other API route answers 401 signed out.
- A pairing link (`?token=` or `#token=` on any URL, and a `#chat=` handoff, a `/pair` link that carries the code as `/pair#token=<code>&chat=<id>`) signs the browser in without typing.
- A code typed on the pairing screen signs the browser in; a wrong one shows an error.
- A plain link opened on `/pair` in a browser that is already signed in asks before it replaces the session.

## How to get to it (user POV)

Open any page signed out, or a link from `npm run pair`, `lh pair`, or Settings → Devices → Create pairing link.

## Driving it with e2e

`tests/e2e/pairing.e2e.ts` (signed out) and `tests/e2e/auth.setup.e2e.ts` (the `learner` session every signed-in test uses). Both fill the `pairing-code` secret (`e2e.config.ts`, `tests/e2e/support/instance.ts`), which mints a one-time code with `createPairingLink` (`selfhost/src/auth-store.ts`, the function `npm run pair` calls) in the instance's data folder, so the code stays out of `report.json` and traces. Locators: the heading "Pair this device", the textbox "Pairing code", the button "Pair", `pair-error`, and `settings-entry` as the signed-in landmark. A link puts the code in the URL, which reports record: a link flow is NOT DRIVEN by hand, and is driven only by a test or a runner that keeps the code out of every artifact (the URL redacted).

## Proof

After pairing, the sidebar footer's Settings button shows and the page is the home graph. A refused code leaves the pairing screen with `pair-error` visible and no session.

## Requests

The pairing screen sends these and no others (`components/pair-screen.tsx`, `lib/browser-pair-handoff.ts`). A signed-out load of any page other than `/pair`, with no link on it, shows the screen and sends nothing of its own.

- One `GET /api/auth/session` per load of `/pair`, a link's included (a token link on `/pair` returns early from the load effect: still one GET in total), answering 200, and none after. A link on another URL sends that one GET too when signed out; signed in, a page other than `/pair` mounts no pairing screen, so a token there sends nothing. A by-hand run cannot see it through `act.mjs console` or the app log: unless a test or request capture observed the screen's traffic, the handover names successful requests unchecked.
- On Pair with a typed code, `POST /api/auth/browser-session`: 200 for a valid code, 401 for a wrong, expired or used one.
- With a link (`?token=` or `#token=` on any URL, and a `#chat=` handoff on `/pair`), signed out: that one `GET /api/auth/session` answering 200 with `authenticated: false`, then, on load and with no click, `POST /api/auth/browser-session`: 200 for a valid code, 401 for a bad one, with the same refusal text on the screen.
- A plain link (`?token=` or `#token=`) opened on `/pair` in a signed-in browser: one `GET /api/auth/session`, then the confirm dialog and no POST. Cancel never posts. Accept posts `{ credential, replace: true }`: 200 for a valid code, 401 for a bad one. The dialog also shows when the session check itself fails, which is a defect on that request.
- A `#chat=` handoff link opened in a signed-in browser: one `GET /api/auth/session`, then the target chat opens with no dialog and no POST. Signed out, a 409 on its POST (another tab signed in after the check) also opens the target chat, with no dialog.

The expected 401s are the POST's, at three steps: the Pair button, the link's automatic post on load, and the confirm dialog's accept. A 409 on the POST is expected only in a flow that deliberately signs the browser in from another tab after the screen last looked, at the POST: between a link's session check and its POST (the race), with 200 or 409 as `docs/specs/login-pairing.md` says; or before Pair is clicked on a signed-out tab showing the pairing form that made no session check (`/chat/new`) or whose check is stale, where the POST carries the new cookie and answers 409 `already_signed_in`. A plain link or a typed code then asks before replacing; a `#chat=` handoff opens its chat with no dialog. It is a defect in any other step, an ordinary signed-in link step and `replace: true` included. A typed code on `/pair` in a signed-in browser is redirected away by the session check. The link rows are NOT DRIVEN by hand (SKILL.md, Sign in); a test or a runner that keeps the code out of every artifact drives them.

Any other request from the screen, or any other failure, is a defect.

## Charters

```
pair-edge|web|fuzzer|Starting signed out at /pair, enter the pairing code empty, with spaces, lowercase, with the dashes missing, and 300 characters long; report any input that signs in when it should not, or an error that is missing or misleading
pair-relink|web|default|Link flow, NOT DRIVEN by hand: only a test or a runner that keeps the code out of every artifact drives it. Signed in (--session learner), open /pair and then a fresh pairing link; report a session replaced without asking or a confirm dialog whose Cancel still signs in
```

## Gotchas

- A pairing code is one-time: each fill of the `pairing-code` secret mints a fresh one.
- The session cookie is named after the port (`lh_session_<port>`), so a session from another run never applies.
