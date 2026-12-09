# Session list

## Sub-features

- The sidebar lists sessions by last activity, with search, a Teaching / Practice / All filter, and folders.
- Right-click a session row for its menu: rename, move, delete (`ctx-delete`, then a confirm).
- Deleting removes the row, closes the open transcript, and removes `data/chats/<id>.json`.

## How to get to it (user POV)

The sidebar on any signed-in page.

## Driving it with e2e

Arrange sessions through the composer (teaching-session.md) and drive the row with `getByTestId("session-row")` filtered by its goal text; the menu opens on right-click (by hand, Shift+F10 on the focused row: Targets in SKILL.md).

`tests/e2e/session-kind-filter.e2e.ts` (deterministic, fake model) starts one teaching session, waits for its row, picks Practice and checks the empty list names the hidden kind ("No practice sessions yet."), then picks All and sees the row again. Locators: `kind-filter-teach`, `kind-filter-practice`, `kind-filter-all`, `session-list`. The filter is kept in localStorage `lh:session-kind-filter`; the test picks All again in a `finally`, so a failed check still leaves it on All.

## Proof

After a delete: no row, and no file in the data folder. The failed requests expected for that exact id are the verifier's own read-only `GET /api/chats/<id>`, made after the delete to check it, answering 404, and, where the charter's back-button step lands on `/chat/<id>`, that page's 404 (`app/chat/[id]/page.tsx` calls `notFound()`). While the deletion is pending and after it succeeds, a read the app sends for that id (its record, `/stream`, `/side-chats`, the coverage ring, the model picker) is a defect: `docs/specs/polish-first-load.md` requires none. After a refused delete (409 running work, 503 extraction winding down, a network error) the held reads resume as that spec says, and the dialog shows the error. Any other request for that id after a delete is a defect unless named here. After a turn on an older session, it moves to the top.

## Charters

```
sessions-order|web|skeptic|Signed in (--session learner), create three sessions with zz-e2e goals, then send a message in the oldest; report a list order, count or label that disagrees with what you did
sessions-delete|web|default|Signed in (--session learner), delete the session you are viewing, then one in a folder; report a transcript still shown, a stale row, or a back button that reopens a deleted session
```

## Gotchas

- Rows render before they are interactive: wait for the row, then right-click it (by hand, click it and press Shift+F10).
