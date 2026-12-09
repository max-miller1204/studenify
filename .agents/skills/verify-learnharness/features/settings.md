# Settings

## Sub-features

Settings is a dialog (`settings-dialog`) with one pane per nav item (`settings-nav-<id>`):

- Providers: model API keys and the Custom endpoint, Subscriptions (ChatGPT, GitHub Copilot, Grok), Claude Code (External CLI), Dictation and Search keys.
- Agent: the Strong, Cheap and Vision models and their thinking levels, the agent's options (concurrency, quizzing, tools, file access, search engine), context and system prompts.
- Appearance, Graph, Keyboard and General.
- Devices: the paired sessions, revoke, Create pairing link.
- Core plugins and Community plugins, then one page per enabled plugin.

## How to get to it (user POV)

The Settings button in the sidebar footer (`settings-entry`), or Ctrl+,. `/settings` is not a page: it redirects to `/chat/new` and opens nothing (`app/settings/page.tsx`).

## Driving it with e2e

The isolated instance's slots hold `e2e-strong`, `e2e-cheap` and `e2e-vision` from the fake model's custom endpoint; the stats bar shows the Strong slot (`stats-model`).

## Proof

A changed slot shows in the stats bar on `/chat/new` and in `GET /api/models`.

## Charters

```
settings-models|web|skeptic|Signed in (--session learner), opening Settings from the sidebar, read every model and provider shown and compare each with the stats bar on /chat/new; report any that disagree
settings-devices|web|default|Signed in (--session learner), opening Settings from the sidebar, create a pairing link, then revoke other sessions; report a revoke that signs this browser out, and, only where a test or a runner keeps the code out of every artifact, a link that is not one-time (opening a link is NOT DRIVEN by hand)
```

## Gotchas

- No provider key reaches the instance: every real provider shows as not connected.
