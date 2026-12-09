## session.model-and-thinking: Change the model and thinking level

- Starts as: paired, with data; `e2e-cheap` pinned to "Reasoning effort: Supported" in Settings > Providers > Custom endpoint (`custom-pin-reasoning-e2e-cheap`), since the fake model reports no reasoning and the level stays Off without it
- Surface: `/chat/<id>`
- Reader: browser
- Code folders: `components/model-picker.tsx`, `components/model-picker-pill.tsx`, `components/stats-bar.tsx`, `app/api/chats/`, `app/api/models/`
- Steps:
  1. Open a session at `/chat/<id>`.
  2. Open the model pill (`stats-model`) and pick `e2e-cheap` (`model-option-e2e-cheap`).
  3. Cycle the thinking level with Shift+Tab (the pill is `stats-thinking`).
  4. Answer the open question: pick an option in the question dock and press Submit answer (the dock takes the composer's place while a question is open, Starting states); that answer is the turn.
- Done when: the pill shows the new model and level; that turn's line in the model log names `e2e-cheap`
