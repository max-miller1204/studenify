## session.model-and-thinking: Change the model and thinking level

- Starts as: paired, with data
- Surface: `/chat/<id>`
- Reader: browser
- Code folders: `components/model-picker.tsx`, `components/model-picker-pill.tsx`, `components/stats-bar.tsx`, `app/api/chats/`, `app/api/models/`
- Steps:
  1. Open a session at `/chat/<id>`.
  2. Open the model pill and pick `e2e-cheap`.
  3. Cycle the thinking level.
  4. Type a message and send it.
- Done when: the pill shows the new model and level; that turn's line in the model log names `e2e-cheap`
