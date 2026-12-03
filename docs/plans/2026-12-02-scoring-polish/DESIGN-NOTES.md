# Board restyle: design notes

Renders are in [shots/](shots/). The `v2-*` files are this pass, taken at 390x844 with web fonts on unless the name says `system-360` (360x780, web fonts removed).

## Score displays: where each one came from

The owner said the earlier score displays were better and today's tap layout was better, so this pass puts an older display on top of the newer tap area. The candidates are in `shots/found-*.png`, each labelled with its file and commit.

- **Kabaddi: the shipped app strip** (`src/designs/design1-mono/scoring/KabaddiScoreStrip.jsx`, master 064a4ad). Picked because it is the one with the timer between the two scores, the detail the owner remembered. Rejected: the Nov 22 master and prototype boards (timer above the scores, not between) and the ICP v2 dark strip (good ring, but a black slab that fights the Kit).
- **Kabaddi, owner note 2026-12-03:** the two team cards now join into one scoreboard and the timer belongs to it. Two shapes, switched with `?strip=notch|frame`:
  - **notch** (default): the cards meet with a 3 px seam; the raid ring sits in a round bite cut into the bottom edge; the match clock and half read on one line under it. Picked because it reads as one premium object and frees the column the timer used to take, so both scores get wider.
  - **frame**: one bordered white board holds team, timer, team, with a little space between each. Kept as the quieter option.
- **Cricket: the shipped app hero** (`src/designs/design1-mono/scoring/cricketBoard.css`). Picked because the mono "BATTING · INNINGS 2" label, the score on a team plate, and the chase line inside the batting colour read fastest. Rejected: Nov 22 boards (score and chase split across cards) and b46e150 (dark box behind the score).
- **Cricket, owner note 2026-12-03:** "This over" moved back out of the hero into the facts card under the players, where the 2edb7ec screen had it. Boundaries keep the Kit gold and wickets the danger red. While step 2 of a wicket is open the over row hides, because the Recorded line already shows that ball and the bar would otherwise be pushed off a 390x844 screen.

## Steps: record first, then optional detail

One pattern for every sport that has a "who and how":

1. **Step 1 records the score.** One tap on an outcome changes the board at once. Nothing waits on step 2.
2. **Step 2 is "who and how", marked Optional.** It shows the recorded result in a green line at the top, then the player picker. Skip keeps the score. Done adds the names.
3. **No roster, no step 2.** With `?roster=0` (or the review's No roster switch) the step never appears and the board stays on step 1.
4. **Undo works at every point.** In step 2 it removes the recorded result too, so the board never shows a score whose detail screen is gone.

Kabaddi: step 1 is the touches row (+1, +2, 3+) and the raid endings (Empty raid, Tackled, Raider out), with Bonus +1 as a gold toggle. Step 2 reuses the defender roster the owner liked: a Touched / Stepped out switch and seven player keys in the defending team's colour.

Cricket: step 1 is runs, Wicket and Extras. Wicket records a wicket at once. Step 2 asks "How out?" with the four common dismissals and a "Stumped, hit wicket" link for the rest; caught and run out then ask who. Extras opens four keys (Wide +1, No-ball +1, Byes, Leg-byes) and a "Wide or no-ball with runs" link; the run combinations sit one tap further in.

## Tap keys: three looks

Switched with `?keys=a|b|c` or the keys row under each board in review.html. Each look applies to cricket runs, Kabaddi points and the basketball 1-2-3. Every look shows the team colour on the key while it is pressed and for a moment after.

- **a, flat:** plain numbers with no box. A border and the team tint appear only on press. Cleanest, but in sunlight the tap zones are only implied.
- **b, lifted:** the 2edb7ec keycaps: white face on a 4 px grey lip; Kabaddi +1 and +2 carry the raiding team's face. Clear, but six to nine raised keys make the pad the loudest thing on screen.
- **c, ruled strip (picked):** one outer edge and hairlines between the numbers, no box per key; a press fills the cell and draws a team-colour bar along its bottom. Picked because the zones stay clear outdoors with one edge instead of nine, and it matches the basketball tile, which already used hairlines.

Basketball in c keeps the shipped hairline tile. The 1-2-3 numbers in that tile were 72 percent white; they are now full white for outdoor contrast.

## Bottom bar

Undo and More were flat grey fills and read as labels. They are now white buttons with a 1 px edge and a 2 px lip, pressing down onto the lip. A disabled Undo drops the fill and lip and keeps a faint edge, so it reads as off rather than missing. Rule change from the last pass: "if it lifts, it scores" now has one exception, these two utility buttons get a 2 px lip, a third of a scoring key's.

## Kit character

- **Type:** the Kit fonts are now embedded (`kit-fonts.js`: Bricolage Grotesque for names and titles, JetBrains Mono for labels), so the renders use them instead of fallbacks.
- **Mono caps labels** from Home name each area: "TOUCHES · BACK SAFE", "SCORE THIS BALL", "OVER 16", the step names.
- **Gold and go:** gold marks the bonus toggle, the Optional chip and boundaries; go green marks a finished step, the Recorded line and Done.
- **Sport marks:** `sport-icons.js` now draws from the app's own marks in `src/lib/sportMarks.js`. The Score Easy logo and sport icons are unchanged.
- **Steps** look like Home's "3 steps to the first point": ink number discs on a dashed line.

## Earlier pass (2edb7ec), still true

- Header from setup: sport-tinted wash, 40 px sport badge, sport name in Bricolage, team names on one line, Finish as an underlined text action.
- Team panels use the setup team-card 168 degree gradient, no gloss, no artwork.
- Tappable team panels (sets sports, football, hockey, basketball team choice) sit on a 6 px lip in a darker shade of their own colour. Panels that only show a score have no lip.
- The ink-edged green key stays only on Resume play and Start next set.

## Not covered

- Dark mode: the prototype has no dark tokens. Not designed or rendered.
- Real phone: all renders are the T3 browser at 390x844 and 360x780. Harsha's look on a phone is still the acceptance.
- Other sports beyond Kabaddi, cricket and basketball were not re-rendered in this pass. Pause and over states, the 3+ count sheet, the light palette and similar team colours were checked earlier in this pass by eye, before the Kabaddi notch and the cricket over move, and not re-checked after.
- Kabaddi step 2 with a roster is 12 px taller than a 390x844 screen, so the page scrolls by 12 px; the bottom bar stays visible.
