# Scoring board polish

Open [review.html](review.html) to go through all nine sports. It is self-contained for the T3 file preview. **Review states** below each board loads its starting states. [index.html](index.html) opens the board on its own.

Run `node build-review.cjs` from this directory after changing the prototype assets to regenerate the review.

- Volleyball, badminton, and table tennis use the [November sets engine](../2026-11-22-scoring-screens/sets-engine.js). Tap a team panel to score. The middle of the bottom bar shows set or game progress, and the scorecard is in More. The white Serving chip marks the server. Finish ends the local preview. Loading another state or refreshing resets it.
- **Basketball:** tap a team tile to show 1, 2, and 3 vertically inside that tile. The other team's score stays visible. Open **Review states** to compare the full-panel zones and horizontal keys. All start at 54–49. For optional player credit after scoring, use **More → Credit last score**.
- **Cricket:** tap runs directly. **Wicket** and **Extras** open choices beneath the score. Try a score-only wicket or choose a dismissal type and next batter. Undo restores the previous delivery. This is one sample T20 chase.
- **Kabaddi:** a quick count or routine raid outcome records the result immediately. **Mark defenders** opens the roster beneath the score for named touches and step-outs. Review and confirm the result. Use Undo to try another outcome in the same sample raid.
- **Tennis:** the three match snapshots show the score, serve artwork and match progress. The scoring keys here are illustrative.

The prototype uses the light Kit canvas and palette from [the app's global styles](../../../src/index.css). The header follows the [setup screen header](../../../src/designs/design1-mono/kit/setup.css): sport badge, sport name, team names, and Finish as a text action. The main scores use the app's condensed numerals, with sizes drawn from the sets, goals, tennis, Kabaddi and Cricket boards. Only keys that score have depth: tappable team panels and the cricket and Kabaddi scoring keys sit on a lip in their own colour. Undo and More are flat grey keys. The ink-edged green key is reserved for resuming play or starting a set or game. [DESIGN-NOTES.md](DESIGN-NOTES.md) explains the choices.

For a direct link, use [`?sport=vb&state=mid`](index.html?sport=vb&state=mid). The sport IDs are `vb`, `bd`, `tt`, `tennis`, `football`, `basketball`, `hockey`, `kabaddi`, and `cricket`. All have `mid`, `pause`, and `over`. The three sets sports also have `first`, `change`, and `deuce`. Volleyball has `decider`, and badminton has `interval`. Add `&names=long` to check wrapping or `&bare=1` to hide Review states for a capture.
