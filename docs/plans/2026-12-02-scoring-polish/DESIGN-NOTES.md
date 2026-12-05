# Kit Craft (Final) scoring boards

On **2026-12-05**, Harsha approved **Kit Craft (Final)** at `b2108fc` on `design/board-redesign`. That is the design reference for the scoring-board implementation. This folder ships the prototype and decision record only. It does not change the app.

## Read first

- [Direction E board decisions](../2026-10-20-direction-e-app-design.md) established that team colour identifies the team, not who is ahead. Kit Craft keeps that decision and retires the old hard-shell control styling.
- [Kit tokens and controls](../../../src/index.css), [Kit component styles](../../../src/designs/design1-mono/kit/), and the app's [board shell](../../../src/designs/design1-mono/scoring/boardShell.css) and [team board](../../../src/designs/design1-mono/scoring/teamBoard.css) are the implementation references.

## Locked rules

1. Remove redundant `ol.steps` steppers. The content tells the scorer which step they are on.
2. Remove enclosing grey trays around the scoring-key grids.
3. Use team colours and the base Kit palette only. Do not introduce off-palette hues or put the Kabaddi `3+` key on a charcoal tile.
4. Replace hard `3px 3px 0` and `0 4px 0` shadows with Kit `--se-lift`, a subtle hairline, and a `scale(0.97)` press. Reserve `.se-go` for primary forward CTAs such as **Done**, **Resume**, and **Start**.
5. Use a solid, subtle hairline on disabled buttons. Never use a dashed border.
6. Remove decorative `<i class="dot">` label dots. Keep pips that convey match state.
7. Keep Kabaddi's joined scoreboard, circular notch raid timer, and seven on-mat pips in one row. The count sits outside the pips on each side, for example `••••••• 7` and `5 ○○•••••`.
8. Replace pastel green `RECORDED` alert boxes with a plain editorial **Recorded** header and a bottom hairline.
9. Remove **Skip** from Step 2. Decide whether to track players in match setup. With tracking off, record the score without opening the detail step.
10. Support Light and Dark for all nine sports: Volleyball, Badminton, Table Tennis, Tennis, Football, Basketball, Hockey, Kabaddi, and Cricket.
11. Use Kit throughout the scoring boards and delete pre-Kit styling as each board migrates. Do not keep an alternate old skin.

## Scoring details to carry forward

- **Cricket.** The batting hero shows the score and chase. **This over** sits in the facts card under the players. An open wicket detail shows the recorded result, so the over row gets out of the way. The score changes when the scorer records the wicket. Undo removes it even while the details are open.
- **Kabaddi.** A raid outcome records points before player credit. When tracking is on, the next step lets the scorer identify defenders who were touched or stepped out. Undo reverses the raid and dismisses the pending details.
- **Sets and goals.** Team colour identifies the scoring side. Point keys and scorekeeping controls retain distinct jobs. Keep the current server legible in the sets sports and keep the opposing score visible while choosing a basketball point value.

Open the [interactive review](review.html) to see the boards in both themes. The refreshed 390×844 Light captures show [Cricket](shots/final-cricket.png), [Kabaddi](shots/final-kabaddi.png), and [Volleyball](shots/final-vb.png). The original [v4 reference captures](shots/) are kept for comparison. The preview uses sample matches and is not a substitute for verifying the scoring logic in the app.
