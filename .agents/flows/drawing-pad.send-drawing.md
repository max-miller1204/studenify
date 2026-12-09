## drawing-pad.send-drawing: Send a drawing as an answer

- Starts as: paired, with data (a session with an open question); Drawing Pad turned on in Settings → Core plugins
- Surface: `/chat/<id>`
- Reader: browser
- Code folders: `app/chat/`, `app/api/chat/`, `app/api/chats/`, `components/chat.tsx`, `components/session-core.ts`, `components/composer.tsx`, `components/top-bar.tsx`, `components/transcript-rows.ts`, `components/artifacts/`, `src/server/chat-handler.ts`, `src/server/chat-creation.ts`, `src/server/turn-service.ts`, `src/server/turn-runs.ts`, `src/server/turn-preparation.ts`, `src/server/events-stream.ts`, `src/server/pi/`, `src/agent/teacher-agent.ts`, `src/agent/tools.ts`, `src/agent/tools/`, `src/agent/prompts/`, `src/store/chats.ts`, `app/plugins/`, `app/api/plugins/`, `components/plugin-manager.ts`, `components/plugin-view.tsx`, `components/plugin-chrome.tsx`, `components/plugins.tsx`, `src/server/plugins.ts`, `src/server/plugin-host.ts`, `src/server/plugin-transport.ts`, `src/core/plugins.ts`, `plugins/drawing-pad/`, `components/plugin-surfaces.tsx`, `components/plugin-surface-shell.tsx`, `components/plugin-submission-adapters.ts`, `components/plugin-submission-runner.ts`, `src/server/submission-images.ts`, `components/keyboard-shortcuts.tsx`, `components/plugin-shortcuts.tsx`, `src/core/plugin-shortcuts.ts`, `src/core/keyboard.ts`
- Steps:
  1. Open the session at `/chat/<id>` and press Draw (Ctrl+Shift+D).
  2. Draw a stroke: with the pen, click the sheet (`click canvas.drawing-pad-ink`); the dot counts as a stroke ("Draw (unsent)" shows).
  3. Close the pad (its Close button, or Escape); the pad covers the session and leaves its controls inert while open, and closing keeps the unsent ink.
  4. Press Submit answer.
- Done when: the answer carries the drawing as an image, in the record and the model request
