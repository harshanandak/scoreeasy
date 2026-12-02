# Scoring board polish

Open [review.html](review.html) to go through all nine sports. It is self-contained for the T3 file preview. **Review states** below each board loads its starting states. [index.html](index.html) opens the board on its own.

Run `node build-review.cjs` from this directory after changing the prototype assets to regenerate the review.

- Volleyball, badminton, and table tennis use the [November sets engine](../2026-11-22-scoring-screens/sets-engine.js). Tap a team panel to score. The middle of the bottom bar shows set or game progress, and the scorecard is in More. The sport artwork follows the server. Finish ends the local preview. Loading another state or refreshing resets it.
- **Basketball:** each team panel is split into three full-width scoring zones for +1, +2, and +3. Open **Review states** to compare the horizontal keys. Both layouts start at 54–49. Basketball, football, and hockey support direct team scoring and undo in the mid-match example. To try optional player credit, score first and select **More → Credit last score**.
- **Cricket:** tap runs on the delivery pad. To rehearse tracking a dismissal, choose **Wicket**, then its type and the next batter. The same sheet offers scoring without player details. **Extras** asks for the type and number of runs. Undo restores the previous delivery. This is one sample T20 chase.
- **Kabaddi:** choose a quick touch count or raid outcome, then confirm it. **Mark defenders** opens the roster and lets you mark touches or step-outs. Confirm and use Undo to try the same raid again. This is a single sample raid.
- **Tennis:** the three match snapshots show the score, serve artwork and match progress. The scoring keys here are illustrative.

The prototype uses the light Kit canvas, type, and panel proportions from [the app's global styles](../../../src/index.css) and [setup styles](../../../src/designs/design1-mono/kit/setupSteps.css). The team colours come from the previous packet's palette. Undo and More use flat controls. The raised green key is reserved for resuming play or starting a set or game.

For a direct link, use [`?sport=vb&state=mid`](index.html?sport=vb&state=mid). The sport IDs are `vb`, `bd`, `tt`, `tennis`, `football`, `basketball`, `hockey`, `kabaddi`, and `cricket`. All have `mid`, `pause`, and `over`. The three sets sports also have `first`, `change`, and `deuce`. Volleyball has `decider`, and badminton has `interval`. Add `&names=long` to check wrapping or `&bare=1` to hide Review states for a capture.
