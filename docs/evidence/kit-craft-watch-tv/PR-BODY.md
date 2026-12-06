## Summary

Spectator Watch and TV still used the pre-Kit scorebug shape: a visible “Serving” label, cards that could change height with state, an always-on TV scan block, and cricket television output that depended on scorer-private detail. This PR builds the owner-approved Kit Craft design from `b6dc71f` for the Watch and TV screens. The improvement list is intentionally deferred to #313.

- Uses one spectator header arrangement across phone Watch, kabaddi, and TV: sport badge, sport/context, one Live/Paused/Final pill, then `⋯`.
- Replaces the visible serve label with the sport-mark watermark only while live or paused; Final has no watermark or accessible serving suffix.
- Keeps sets-sport cards fixed at the approved height with a reserved two-line name area and detail row.
- Moves spectator options into the shared `MonoSheet` modal stack with `Share live score` and `TV / Projector view` / `Exit TV view`.
- Removes the permanent TV QR/scan block and adds the sport-specific footer context.
- Splits cricket into a pinned hero plus scrolling facts on phone and the two-column hero/facts arrangement on TV.

## Truthfulness notes

Cricket striker, non-striker, bowler, partnership, delivery detail, total overs, balls left, required rate, and format are **not** published in the public live snapshot. They are therefore hidden rather than invented. This is why the cricket evidence intentionally differs from the concept in those slots: it shows only values derived from the published aggregate line (`runs/wickets`, overs, innings, target, opposition score, current run rate, chase progress). The TV footer likewise omits the unpublished format label.

## Phone evidence (head @HEAD@)

Light, 390×844, beside the approved concept:

![Watch volleyball comparison](compare-watch-volleyball-390.png)
![Watch cricket comparison](compare-watch-cricket-390.png)
![Watch kabaddi comparison](compare-watch-kabaddi-390.png)

Dark, 390×844, beside the approved concept:

![Watch volleyball dark comparison](compare-watch-volleyball-390-dark.png)

Live, paused, and final at 390×844; the cards remain the same size and the final has no serve watermark:

![Watch volleyball live](watch-volleyball-live-390.png)
![Watch volleyball paused](watch-volleyball-paused-390.png)
![Watch volleyball final](watch-volleyball-final-390.png)

360×780 and font-blocked captures:

- [Volleyball 360](watch-volleyball-live-360.png) / [Volleyball 360, fonts blocked](watch-volleyball-live-360-fontsblocked.png)
- [Volleyball 390, fonts blocked](watch-volleyball-live-390-fontsblocked.png)
- [Cricket 360](watch-cricket-live-360.png) / [Cricket 360, fonts blocked](watch-cricket-live-360-fontsblocked.png)
- [Cricket 390, fonts blocked](watch-cricket-live-390-fontsblocked.png)
- [Kabaddi 360](watch-kabaddi-live-360.png) / [Kabaddi 360, fonts blocked](watch-kabaddi-live-360-fontsblocked.png)
- [Kabaddi 390, fonts blocked](watch-kabaddi-live-390-fontsblocked.png)

Match options sheet:

![Match options sheet](watch-volleyball-options-390.png)

## TV evidence (1280×720, head @HEAD@)

![TV volleyball comparison](compare-tv-volleyball-1280.png)
![TV cricket comparison](compare-tv-cricket-1280.png)
![TV kabaddi comparison](compare-tv-kabaddi-1280.png)

Individual captures: [volleyball](tv-volleyball-1280.png), [cricket](tv-cricket-1280.png), [kabaddi](tv-kabaddi-1280.png).

## Acceptance walkthrough

- Watch volleyball live, paused, and final: captured above in light; live also captured in dark. Card geometry is unchanged across the three states.
- Watch cricket: captured at both phone widths and in both font conditions.
- Watch kabaddi: captured at both phone widths and in both font conditions.
- TV volleyball, cricket, and kabaddi: captured at 1280×720.
- Match options: captured open on the phone viewport.
- No QR block appears on the TV scoreboard.
- The evidence harness renders the shipped Watch/TV components through the internal showcase route; captures were taken headlessly with `windowsHide: true` and compressed below the 250KB-per-image limit.

## Tests changed for the approved behaviour change

- `MonoWatchMatch.test.jsx`: status vocabulary is now sentence-case `Live`/`Paused`/`Final`; kabaddi mat copy is exposed through the region label; cricket TV points are checked in the hero/facts layout; the options assertions now follow `MonoSheet` focus, Escape, backdrop, and trigger-return behaviour; the old `Done`/BoardShell-sheet expectations were removed.
- `BoardShell.test.jsx`: spectator options are asserted to be outside the scorer BoardShell Craft treatment and inside the shared `MonoSheet`; spectator `.sb-more` / `.watch-load` keep their approved quiet border-and-lift exception.
- Added `BroadcastTeams.test.jsx` for the fixed card class, no visible “Serving” text, serving-team-only watermark in live/paused, no Final watermark/serving accessible suffix, and cricket public-snapshot derivation/fallback behaviour.

No test assertion was loosened; updates only track the approved spectator-sheet, status-label, and serve-marker behaviour.

## Validation

Local test execution was intentionally skipped per the owner rule; hosted CI is the test gate.

- `bun run lint`: exit 0 (`0 errors, 27 warnings`; warnings are pre-existing Convex table-id and unused eslint-disable warnings)
- `bun run type-check`: exit 0
- `bun run build`: exit 0

🤖 Generated with [Claude Code](https://claude.com/claude-code)
