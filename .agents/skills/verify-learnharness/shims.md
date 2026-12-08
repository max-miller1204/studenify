# Outside services

Every service outside the app that LearnHarness or its e2e harness talks to,
whether a verification run fakes it, and what that leaves undriveable. The
isolated instance (`tests/e2e/support/serve.ts`) runs no provider key
(`LH_IGNORE_ENV_KEYS=1`), an empty `CLAUDE_CONFIG_DIR` and no update feed, so
a service it does not fake is either refused or reached with no account.
Name each one a flow touches in the handover's surfaces not driven.

| Service | Faked? | Undriveable | In the handover |
| --- | --- | --- | --- |
| LLM providers (the pi SDK's providers, the custom OpenAI-compatible provider) | Yes: `tests/e2e/support/fake-model.ts`, an OpenAI-compatible server connected as the keyless custom provider and set in the Strong, Cheap and Vision slots (`e2e-strong`, `e2e-cheap`, `e2e-vision`); a scenario scripts its replies, `__fake/fail` its failures | What a real model says or does with a prompt or tool schema; every provider's own request and streaming code but the custom provider's | "Model: the fake model, scenario `<file>`"; a change to prompts, tool schemas or provider code adds a real-model look or says it is missing |
| Model catalog (`pi.dev`, `src/server/remote-model-catalog.ts`) | No, and never contacted: `refresh()` returns `no-providers` before any fetch unless a supported built-in provider has a key, and the instance has none | Catalog refresh results; the slots name the fake's models, so no flow depends on it | Only when the change touches the catalog |
| Subscription sign-in and subscription models (ChatGPT and the other subscription providers; Settings → Subscriptions) | No | Signing in, subscription models, subscription search | "Subscriptions: not driven, no account in the instance" |
| Claude Code as a model provider (`src/agent/claude-code/`, the `claude` CLI) | No: the instance's `CLAUDE_CONFIG_DIR` is empty | Turns on the Claude Code provider | "Claude Code provider: not driven, no signed-in CLI" |
| Web search (Tavily, Brave, Exa, Firecrawl, Ollama; `src/server/search.ts`) | No, and not to be faked | Search results in a turn, a search key's check in Settings | "Web search: not driven, no key and no fake" |
| Web page fetch tool (`src/agent/tools/web.ts`: the page itself, then `r.jina.ai` only when local extraction of a successful HTML response fails) | No: real network when reachable | A fetched page's content, which changes; the fake model can call the tool, but the result is whatever the network returns | "Web fetch: result not asserted, live network" |
| Speech to text (Deepgram; `/api/stt/token`, `components/dictation.tsx`) | No, and not to be faked | Dictation: with no key `/api/stt/token` answers 503, expected only at the dictation-hook steps in SKILL.md layer 4 | "Dictation: not driven, no Deepgram key" |
| Update feed (the self-host `lh` feed, GitHub releases; the desktop app's `electron-updater`) | No: the instance has no feed (`LH_FEED_URL` empty, `LH_SELFHOST=0`), so the sidebar footer says "Updates unavailable" (expected noise) | Update, install and rollback; signed updates are checked by hand against the feed fixture (SKILL.md, What e2e does not drive) | "Updates: not driven in e2e" plus the by-hand result when the change reaches them |
| e2e's own agents: an ACP coding agent (Claude Code, Codex) for `agent.act` and `agent.assert`; ChatGPT `gpt-6-luna` for `agent.waitFor`, `agent.extract`, `e2e explore` and bug bashes | No: they need a signed-in CLI or `npx e2e login openai` | The `agent`-tagged tests where neither is signed in (CI, jeb's container) | "`agent` tests: not run, no signed-in agent" |
| GitHub (the `@e2e-dev/github` reporter) | No: it writes the job summary on GitHub Actions only | Nothing a learner sees | Nothing |
