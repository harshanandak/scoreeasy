# Scoring board polish

Open [review.html](review.html) to go through all nine sports. It is self-contained for the T3 file preview. **Review states** below each board loads its starting states, and the rows under it switch the key look, the Kabaddi timer shape and the roster. [index.html](index.html) opens the board on its own.

Run `node build-review.cjs` from this directory after changing the prototype assets to regenerate the review.

- Volleyball, badminton, and table tennis use the [November sets engine](../2026-11-22-scoring-screens/sets-engine.js). Tap a team panel to score. The middle of the bottom bar shows set or game progress, and the scorecard is in More. The white Serving chip marks the server. Finish ends the local preview. Loading another state or refreshing resets it.
- **Basketball:** tap a team tile to show 1, 2, and 3 vertically inside that tile. The other team's score stays visible. Open **Review states** to compare the full-panel zones and horizontal keys. All start at 54–49. For optional player credit after scoring, use **More → Credit last score**.
- **Cricket:** tap runs directly. **Wicket** records the wicket at once, then step 2 asks how out and who, which you can skip. **Extras** opens Wide +1, No-ball +1, Byes and Leg-byes, with the run combinations behind a link. Undo works at every step. This is one sample T20 chase.
- **Kabaddi:** step 1 records the raid with one tap (+1, +2, 3+, Empty raid, Tackled, Raider out, with Bonus +1 as a toggle). Step 2, optional, names who was touched or stepped out on the defender roster. Skip keeps the score. Undo resets the sample raid.
- **Tennis:** the three match snapshots show the score, serve artwork and match progress. The scoring keys here are illustrative.

The prototype uses the light Kit canvas and palette from [the app's global styles](../../../src/index.css), the Kit fonts embedded in `kit-fonts.js`, and the app's sport marks from `src/lib/sportMarks.js`. [DESIGN-NOTES.md](DESIGN-NOTES.md) explains the choices and lists what was not checked.

For a direct link, use [`?sport=vb&state=mid`](index.html?sport=vb&state=mid). The sport IDs are `vb`, `bd`, `tt`, `tennis`, `football`, `basketball`, `hockey`, `kabaddi`, and `cricket`. All have `mid`, `pause`, and `over`. The three sets sports also have `first`, `change`, and `deuce`. Volleyball has `decider`, and badminton has `interval`.

Flags:

- `&keys=a|b|c`: tap key look, flat, lifted or ruled strip (default c).
- `&strip=notch|frame`: Kabaddi timer in a notch under the joined scoreboard, or framed between the teams (default notch).
- `&roster=0`: no team roster, so the optional step 2 never appears.
- `&palette=light`: the light team palette.
- `&names=long` to check wrapping, `&bare=1` to hide the review rows for a capture.
