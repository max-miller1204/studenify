## settings.subscriptions: Connect a subscription

- Starts as: paired, empty; a ChatGPT, GitHub Copilot or Grok account
- Surface: Settings → Providers
- Reader: browser
- Code folders: `components/settings/settings-dialog.tsx`, `app/api/settings/`, `src/server/settings-body.ts`, `src/store/settings.ts`, `src/core/settings.ts`, `components/settings/subscription-connections.tsx`, `components/settings/chatgpt-connection.tsx`, `app/api/subscriptions/`, `src/server/web-subscriptions.ts`, `src/server/web-subscription-http.ts`, `src/agent/subscription-runtime.ts`, `components/sidebar.tsx`, `components/keyboard-shortcuts.tsx`, `src/core/keyboard.ts`
- Steps:
  1. Open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,) and press Providers in its nav (`settings-nav-keys`; the Providers item, its id is historical).
  2. Under Subscriptions, press Connect on one; each row has its own: ChatGPT `chatgpt-login`, GitHub Copilot `[data-testid="github-copilot-connection"] >> role=button[name="Connect"]`, Grok `[data-testid="xai-connection"] >> role=button[name="Connect"]`.
  3. ChatGPT: press Continue with ChatGPT (`chatgpt-proceed`). Copilot or Grok: the dialog shows a notice first; press Continue, then `[data-testid="subscription-connection-dialog"] >> role=button[name="Connect"]`.
  4. Sign in to the account.
- Done when: the account is connected and its models are listed
