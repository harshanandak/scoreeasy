# Scoring board polish

Open [index.html](index.html) directly in a browser. The sport tile opens the sport picker. **Review states** at the bottom loads a starting state for that sport.

- Volleyball, badminton, and table tennis use the [November sets engine](../2026-11-22-scoring-screens/sets-engine.js). Score with the team panels, undo the last action, and use the between-game or end-change controls when they appear. Finish ends the local preview. Loading another state or refreshing resets it.
- Tennis, football, basketball, hockey, kabaddi, and cricket show a mid-match, break, and completed match based on the [November examples](../2026-11-22-scoring-screens/concept.js). Scoring controls in these six examples are illustrative. Scorecard and the cricket Extras sheet can be opened.

The prototype uses the light Kit canvas, type, and panel proportions from [the app's global styles](../../../src/index.css) and [setup styles](../../../src/designs/design1-mono/kit/setupSteps.css). The team colours come from the previous packet's palette. Undo, Scorecard, and More use flat controls. The raised green key is reserved for resuming play or starting a set or game.

For a direct link, use [`?sport=vb&state=mid`](index.html?sport=vb&state=mid). The sport IDs are `vb`, `bd`, `tt`, `tennis`, `football`, `basketball`, `hockey`, `kabaddi`, and `cricket`. All have `mid`, `pause`, and `over`. The three sets sports also have `first`, `change`, and `deuce`. Volleyball has `decider`, and badminton has `interval`. Add `&names=long` to check wrapping or `&bare=1` to hide Review states for a capture.
