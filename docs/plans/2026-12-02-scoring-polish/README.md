# Scoring board polish

Open [review.html](review.html) to go through all nine sports. **Review states** below each board loads its starting states. [index.html](index.html) opens the board on its own.

- Volleyball, badminton, and table tennis use the [November sets engine](../2026-11-22-scoring-screens/sets-engine.js). Tap a team panel to score. The middle of the bottom bar shows set or game progress, and the scorecard is in More. The sport artwork follows the server. Finish ends the local preview. Loading another state or refreshing resets it.
- Tennis, football, basketball, hockey, kabaddi, and cricket show a mid-match, break, and completed match based on the [November examples](../2026-11-22-scoring-screens/concept.js). The bottom bar shows the relevant set, clock, period or innings. Scoring controls in these examples are illustrative. Scorecard is in More, and the cricket Extras sheet can be opened.

The prototype uses the light Kit canvas, type, and panel proportions from [the app's global styles](../../../src/index.css) and [setup styles](../../../src/designs/design1-mono/kit/setupSteps.css). The team colours come from the previous packet's palette. Undo and More use flat controls. The raised green key is reserved for resuming play or starting a set or game.

For a direct link, use [`?sport=vb&state=mid`](index.html?sport=vb&state=mid). The sport IDs are `vb`, `bd`, `tt`, `tennis`, `football`, `basketball`, `hockey`, `kabaddi`, and `cricket`. All have `mid`, `pause`, and `over`. The three sets sports also have `first`, `change`, and `deuce`. Volleyball has `decider`, and badminton has `interval`. Add `&names=long` to check wrapping or `&bare=1` to hide Review states for a capture.
