# Kit Craft (Final) scoring boards

Open [review.html](review.html), then choose a sport and switch between **Light** and **Dark**. The review is self-contained. Use **Review states** below the board to load test scores or toggle the sample roster. [index.html](index.html) opens the board by itself.

After editing the prototype assets, regenerate the review from the repository root with:

```sh
node docs/plans/2026-12-02-scoring-polish/build-review.cjs
```

The prototype uses local fixtures, fonts and the November sets engine. It does not update real matches. Refresh or choose a review state to reset the board.

- **Volleyball, Badminton and Table Tennis.** Tap a team panel to score. The **Serving** chip marks the server. Set or game progress sits in the bottom bar and the scorecard is under **More**.
- **Football and Hockey.** Tap the scoring team to add a goal.
- **Basketball.** Tap a team tile to reveal its 1, 2, and 3 point choices. The opposing score stays visible. **More → Credit last score** shows sample player credit.
- **Tennis.** The snapshots show score, server and match progress. The scoring keys are illustrative.
- **Cricket.** Tap runs directly or use **Extras**. **Wicket** records the wicket before asking **How out?**. Undo reverses it even with the detail step open.
- **Kabaddi.** Record an outcome on Step 1. If a sample roster is on, Step 2 lets you select defenders who were touched or stepped out. Undo reverses the raid.

For a direct link, start with [Volleyball mid-match](index.html?sport=vb&state=mid). The sport IDs are `vb`, `bd`, `tt`, `tennis`, `football`, `basketball`, `hockey`, `kabaddi`, and `cricket`. Each has `mid`, `pause`, and `over` snapshots. The three sets sports also have `first`, `change`, and `deuce`. Volleyball has `decider` and Badminton has `interval`.

Add `&theme=dark` for Dark, `&roster=0` to try scoring without player details, `&names=long` to check wrapping, or `&bare=1` for the board without review controls.

[Design notes](DESIGN-NOTES.md) record Harsha's approval and the eleven locked rules.
