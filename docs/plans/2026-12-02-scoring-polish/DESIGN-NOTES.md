# Board restyle: design notes

Layouts are unchanged. Panel sizes, positions and what sits where match head b46e150. Only the look changed. Before and after renders are in [shots/](shots/).

## What we took from Home and setup

- **Header from setup.** The setup screen has no header card: a sport-tinted wash fades down from the top of the screen, then a 40 px sport badge (168 degree gradient, top highlight), the sport name in Bricolage, a quiet second line, and an underlined text action on the right. The board now uses the same parts: badge, sport name, team names on one line, and Finish as an underlined text action like "Tournament".
- **Team panels from the team cards.** Setup team cards are a plain 168 degree team gradient with no gloss and no artwork. The board panels now use that exact gradient.
- **Grey step pills from setup.** Inactive setup steps are grey filled pills with no border. Undo and More now use that fill.
- **Mono caps labels from Home.** Home labels its story cards in JetBrains Mono caps ("TENNIS · GAME 1") over Barlow Condensed numbers. The middle of the bottom bar now reads the same way: "SET 2" over "0 – 1", or "QUARTER 3 OF 4" over "04:32 left".
- **The white Serving chip from the live app board.** The shipped board marks the server with a white pill. The prototype now does too, with the sport icon inside.

## Where depth goes, and why only there

One rule: **if it lifts, it scores.**

- Tappable team panels (sets sports, football, hockey, basketball team choice) sit on a 6 px lip in a darker shade of their own team colour. Pressing moves the panel down 4 px onto the lip.
- Cricket run keys, Wicket and Extras, and the Kabaddi raid keys are keycaps: a white face on a 4 px grey lip. A key that scores for one team (Kabaddi +1 and +2) gets that team's face and lip.
- The ink-edged green key (`.se-ctl` style) stays only on Resume play and Start next set, the one forward action, as on setup.

Everything else is flat: the header, the cricket scoresheet card, the raid clock, Undo, More, the match status. Panels that only show a score (Kabaddi teams, the cricket batting card, finished matches, the illustrative tennis board) have no lip, so the scorer never tries to tap a display.

## The new idea

The board is a set of keys you press, not cards you look at. Depth comes from a coloured lip under each scoring key instead of a black outline and black shadow. The colour of the lip says which team the press scores for, so the depth carries information. It also works for any colour pair: each lip is computed from that team's own darkest shade.

## What we removed

- The faded sport-ball watermark on the serving panel, and the white gloss band on every team panel.
- The header card, its border and gradient fill, the two-line "A v B" title, and the bordered Finish button.
- The dashed border on a disabled Undo, the outlined Undo and More, and the bordered pill around set progress with its "0 sets won · 1 set won" text.
- The sport icon repeated in the bottom bar (it is already in the header badge).
- Cricket: pale blue run keys with solid blue 4 and 6, the dark box behind the score, and the four separate info cards. Chase, other innings, players and the over now form one ruled scoresheet card. Ball marks are round.
- Kabaddi: the tinted card around the raid name and clock.

## Not covered

- Dark mode. The prototype has no dark tokens before or after this change, so nothing new can break, but it was not designed or rendered.
- Renders cover volleyball, cricket, Kabaddi and basketball in the mid state. Other sports and states were checked by eye only (tennis, football, the volleyball first-serve state, two similar reds, and the light palette).
