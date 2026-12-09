# Flow map

A flow is one thing a learner or a native client does in the app, from a starting state to a result they can see: who starts it, the surface, what reads the result, the code it runs through, the steps and what done looks like. Each flow has a file of its own here, named after its ID.

- A flow ID is `<area>.<flow>`: lowercase letters, digits and hyphens on each side of one dot, the area first. An ID is never renamed and never reused for another flow; a removed flow's ID is retired.
- A PR that adds or changes a user flow adds or updates its entry here, and its line below, in the same PR.
- "Starts as" uses the words `paired`, `not paired`, `empty` and `with data`, defined once in the skill's [Starting states](../skills/verify-learnharness/SKILL.md#starting-states); a step's targets and the named ones (the composer, a fresh goal, send a fresh goal, a row's menu, close Settings) are in its [Targets](../skills/verify-learnharness/SKILL.md#targets).
- The [verify-learnharness](../skills/verify-learnharness/SKILL.md) skill drives these flows. Statuses and verdicts live in the flow registry that [AGENTS.md](../../AGENTS.md) names, not here.

## Pairing and sign-in

Feature file: [Pairing and sign-in](../skills/verify-learnharness/features/pairing.md).

- [pairing.signed-out-redirect](pairing.signed-out-redirect.md): Open a page signed out
- [pairing.enter-code](pairing.enter-code.md): Pair this browser with a typed code
- [pairing.wrong-code](pairing.wrong-code.md): Pair with a wrong code
- [pairing.open-pair-signed-in](pairing.open-pair-signed-in.md): Open the pairing screen while signed in
- [pairing.open-link](pairing.open-link.md): Sign in from a pairing link
- [pairing.relink-confirm](pairing.relink-confirm.md): Cancel or accept a relink
- [pairing.chat-handoff](pairing.chat-handoff.md): Open a chat handoff link

## Teaching session

Feature file: [Teaching session](../skills/verify-learnharness/features/teaching-session.md).

- [session.start-teaching](session.start-teaching.md): Start a teaching session
- [session.start-from-home](session.start-from-home.md): Start a session from Home
- [session.answer-question](session.answer-question.md): Answer the tutor's question
- [session.answer-dont-know](session.answer-dont-know.md): Answer "I don't know"
- [session.reload-transcript](session.reload-transcript.md): Reload and go back and forward
- [session.dismiss-question](session.dismiss-question.md): Dismiss an open question
- [session.stop-turn](session.stop-turn.md): Stop a running turn
- [session.steer](session.steer.md): Steer a running turn
- [session.failed-turn-retry](session.failed-turn-retry.md): Retry a failed turn
- [session.malformed-question](session.malformed-question.md): Retry a malformed question
- [session.rename](session.rename.md): Rename a session from the top bar
- [session.side-chat](session.side-chat.md): Ask a side question
- [session.cite-selection](session.cite-selection.md): Cite a passage of a tutor reply
- [session.find](session.find.md): Find text in a session
- [session.model-and-thinking](session.model-and-thinking.md): Change the model and thinking level
- [session.attach-files](session.attach-files.md): Attach a file to a goal
- [session.math-reply](session.math-reply.md): Read a reply with math
- [session.mermaid-and-code](session.mermaid-and-code.md): Read a diagram and a code block
- [session.plan-and-phases](session.plan-and-phases.md): Go from probing to a plan and teaching
- [session.image-card](session.image-card.md): Open a tutor's image
- [session.visual-and-demo](session.visual-and-demo.md): Open a visual or a demo
- [session.research-brief](session.research-brief.md): Read a research brief
- [session.dictation](session.dictation.md): Dictate into the composer
- [practice.start-new](practice.start-new.md): Start a practice session
- [practice.solve-problem](practice.solve-problem.md): Solve a practice problem
- [practice.pick-nodes](practice.pick-nodes.md): Practise picked graph nodes

## Session list

Feature file: [Session list](../skills/verify-learnharness/features/session-list.md).

- [sessions.list-order](sessions.list-order.md): See sessions ordered by activity
- [sessions.search](sessions.search.md): Search sessions
- [sessions.kind-filter](sessions.kind-filter.md): Filter sessions by kind
- [sessions.rename](sessions.rename.md): Rename a session from its row
- [sessions.delete](sessions.delete.md): Delete a session
- [sessions.folders](sessions.folders.md): Make, rename, nest and delete folders
- [sessions.move-to-folder](sessions.move-to-folder.md): Move a session into a folder
- [sessions.export-markdown](sessions.export-markdown.md): Export a session as Markdown
- [sessions.background-agents](sessions.background-agents.md): Watch and stop a background job

## Settings

Feature file: [Settings](../skills/verify-learnharness/features/settings.md).

- [settings.open](settings.open.md): Open Settings and step through its panes
- [settings.provider-key](settings.provider-key.md): Add and delete a provider key
- [settings.custom-endpoint](settings.custom-endpoint.md): Edit, disconnect and reconnect the custom endpoint
- [settings.subscriptions](settings.subscriptions.md): Connect a subscription
- [settings.claude-code-status](settings.claude-code-status.md): Check the Claude Code CLI
- [settings.dictation-language](settings.dictation-language.md): Pick the dictation language
- [settings.slot-models](settings.slot-models.md): Set the Strong, Cheap and Vision models
- [settings.agent-options](settings.agent-options.md): Change the agent options
- [settings.prompt-override](settings.prompt-override.md): Override the Prober's system prompt
- [settings.appearance](settings.appearance.md): Change the theme, font size and width
- [settings.graph-options](settings.graph-options.md): Turn graph rendering off and on
- [settings.keyboard](settings.keyboard.md): Rebind a shortcut
- [settings.devices-create-link](settings.devices-create-link.md): Create a pairing link
- [settings.devices-revoke](settings.devices-revoke.md): Revoke other devices
- [settings.general-version](settings.general-version.md): Read the version and update settings
- [settings.core-plugins](settings.core-plugins.md): Enable and disable the core plugins
- [settings.community-plugins](settings.community-plugins.md): Read the community plugins pane
- [settings.setup-models](settings.setup-models.md): Set up models from Home

## Knowledge graph and notes import

Feature file: [Knowledge graph and notes import](../skills/verify-learnharness/features/graph.md).

- [graph.empty-home](graph.empty-home.md): Open an empty Home
- [graph.chains-table](graph.chains-table.md): Search and sort the chains table
- [graph.chains-folders](graph.chains-folders.md): Add a folder and rename sources
- [graph.delete-source](graph.delete-source.md): Delete a source
- [graph.import-files](graph.import-files.md): Import a note file
- [graph.import-folder](graph.import-folder.md): Import a folder of notes
- [graph.extract-session](graph.extract-session.md): Extract a session into the graph
- [graph.explore-nodes](graph.explore-nodes.md): Explore graph nodes
- [graph.delete-node](graph.delete-node.md): Delete a graph node

## Sidebar update pill and capsule

Feature file: [Sidebar update pill and capsule](../skills/verify-learnharness/features/update-pill.md).

- [updates.unavailable-pill](updates.unavailable-pill.md): Hover the unavailable update pill
- [updates.footer-keyboard](updates.footer-keyboard.md): Tab through the sidebar footer
- [updates.self-host-offer](updates.self-host-offer.md): Install an offered update
- [updates.desktop-capsule](updates.desktop-capsule.md): Run Update everything in the desktop app
- [updates.whats-new](updates.whats-new.md): Read What's new after an update

## Client protocol

Feature file: [Client protocol](../skills/verify-learnharness/features/client-protocol.md).

- [protocol.server-info](protocol.server-info.md): Read the server info
- [protocol.version-mismatch](protocol.version-mismatch.md): Send requests naming another protocol version
- [protocol.native-pair](protocol.native-pair.md): Trade a pairing code for a bearer token
- [protocol.session-turn](protocol.session-turn.md): Run a turn as a native client
- [protocol.abort-turn](protocol.abort-turn.md): Abort a turn as a native client
- [protocol.session-image](protocol.session-image.md): Fetch a session's image

## Plugin views

No feature file. Core plugins start disabled in a new data folder, so each plugin flow starts with its plugin turned on in Settings → Core plugins.

- [flashcards.open-library](flashcards.open-library.md): Open the flashcards library
- [flashcards.create-deck](flashcards.create-deck.md): Create a deck
- [flashcards.generate](flashcards.generate.md): Generate flashcards
- [flashcards.review](flashcards.review.md): Review due flashcards
- [flashcards.settings](flashcards.settings.md): Change the flashcards settings
- [coding-questions.answer-question](coding-questions.answer-question.md): Answer a coding question
- [coding-questions.solve-problem](coding-questions.solve-problem.md): Solve a coding problem
- [drawing-pad.open-pad](drawing-pad.open-pad.md): Open the drawing pad
- [drawing-pad.send-drawing](drawing-pad.send-drawing.md): Send a drawing as an answer
- [drawing-pad.settings](drawing-pad.settings.md): Change the drawing pad settings
- [rich-code-blocks.settings](rich-code-blocks.settings.md): Turn on SMILES, ABC and TikZ
- [rich-code-blocks.render](rich-code-blocks.render.md): Read rendered SMILES, ABC and TikZ blocks
