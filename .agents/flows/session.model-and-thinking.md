## session.model-and-thinking: Change the model and thinking level

- Starts as: paired, with data; an instance of its own (the reasoning pin stays set)
- Surface: `/chat/<id>`
- Reader: browser
- Code folders: `components/model-picker.tsx`, `components/model-picker-pill.tsx`, `components/stats-bar.tsx`, `app/api/chats/`, `app/api/models/`
- Steps:
  1. Pin reasoning for `e2e-cheap`, since the fake model reports no reasoning and the level stays Off without it: open Settings (the sidebar footer's Settings button, `settings-entry`, or Ctrl+,), press Providers (`settings-nav-keys`; the Providers item, its id is historical), open Custom endpoint (`custom-endpoint-row-btn`), pick "Reasoning effort: Supported" for `e2e-cheap` (`custom-pin-reasoning-e2e-cheap`, a select), press Save limits (`custom-pins-save`; until then the pin is only a draft) and close Settings (`settings-close`).
  2. Open a session at `/chat/<id>`.
  3. Open the model pill (`stats-model`) and pick `e2e-cheap` (`model-option-e2e-cheap`).
  4. Cycle the thinking level with Shift+Tab (the pill is `stats-thinking`).
  5. Answer the open question: pick an option in the question dock and press Submit answer (the dock takes the composer's place while a question is open, Starting states); that answer is the turn.
- Done when: the pill shows the new model and level; that turn's line in the model log names `e2e-cheap`
