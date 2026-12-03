const cricketPreview = (() => {
  const runValues = [0, 1, 2, 3, 4, 6];
  const extras = { wide: 'Wide', noball: 'No-ball', bye: 'Bye', legbye: 'Leg-bye' };
  const dismissals = { bowled: 'Bowled', caught: 'Caught', lbw: 'LBW', runout: 'Run out', stumped: 'Stumped', hitwicket: 'Hit wicket' };
  const commonDismissals = ['bowled', 'caught', 'lbw', 'runout'];
  const reserves = ['M. Khan', 'D. Shah', 'K. Pawar', 'V. Jadhav', 'N. Mehta', 'A. Naik'];
  const firstOver = [{ mark: '1', runs: 1 }, { mark: '0', runs: 0 }, { mark: '4', runs: 4 },
    { mark: '1', runs: 1 }, { mark: '0', runs: 0 }, { mark: '0', runs: 0 }];
  const target = 146;
  const totalBalls = 120;
  const overs = (balls) => `${Math.floor(balls / 6)}.${balls % 6}`;
  const oversBalls = (value) => {
    const [completed, remainder] = value.split('.').map(Number);
    return completed * 6 + remainder;
  };
  const matchOver = (runs, wickets, balls) => runs >= target || wickets === 10 || balls === totalBalls;
  const runLabel = (count) => `${count} ${count === 1 ? 'run' : 'runs'}`;
  const scoreText = ({ runs, wickets }) => `${runs}/${wickets}`;
  let current;
  let history;
  let wicketDraft;
  let live;
  let hasRoster = true;
  // Step 1 records the wicket at once. While step 2 ("who and how") is open, `current` is the ball before
  // the wicket so the dismissal can be re-recorded in full, and the board shows `afterWicket`.
  let afterWicket = null;
  const view = () => afterWicket ?? current;
  reset();

  function reset({ roster = hasRoster } = {}) {
    hasRoster = roster;
    current = {
      runs: 120, wickets: 3, balls: 96, freeHit: false, tracking: roster,
      strike: ['S. Iyer', 'A. Patel'],
      batters: { 'S. Iyer': { runs: 32, balls: 24 }, 'A. Patel': { runs: 18, balls: 12 } },
      bowlers: [
        { name: 'R. Singh', runs: 24, wickets: 2, balls: 18 },
        { name: 'N. Desai', runs: 26, wickets: 1, balls: 18 },
        { name: 'K. Menon', runs: 20, wickets: 0, balls: 18 },
        { name: 'S. Rao', runs: 23, wickets: 0, balls: 18 },
      ],
      over: [], previous: firstOver,
    };
    history = [];
    wicketDraft = null;
    afterWicket = null;
    live = false;
  }

  function result(runs, wickets, balls) {
    if (runs >= target) {
      const remaining = totalBalls - balls;
      const wicketsLeft = 10 - wickets;
      return `Won by ${wicketsLeft} ${wicketsLeft === 1 ? 'wicket' : 'wickets'} · ${remaining} ${remaining === 1 ? 'ball' : 'balls'} remaining`;
    }
    if (runs === target - 1) return 'Scores tied';
    return `Lost by ${runLabel(target - 1 - runs)}`;
  }

  function summary(state, ctx) {
    const shown = view();
    const batting = state.batting === 'A' ? 0 : 1;
    const other = 1 - batting;
    const names = ctx.names();
    const completed = ctx.scene === 'over' || (ctx.scene === 'mid' && matchOver(shown.runs, shown.wickets, shown.balls));
    const scores = state.score.slice();
    const inningsOvers = state.overs.slice();
    if (ctx.scene === 'mid') {
      scores[batting] = scoreText(shown);
      inningsOvers[batting] = overs(shown.balls);
    }
    const detail = completed
      ? result(...scores[batting].split('/').map(Number), oversBalls(inningsOvers[batting]))
      : ctx.scene === 'mid' ? `Need ${target - shown.runs} from ${totalBalls - shown.balls} balls`
        : `${names[other]} target ${target}`;
    return { batting, other, names, scores, inningsOvers, detail, completed };
  }

  function board(state, ctx) {
    const { scene, esc, utility, matchProgress } = ctx;
    hasRoster = ctx.roster;
    const { batting, other, names, scores, inningsOvers, detail, completed } = summary(state, ctx);
    live = scene === 'mid' && !completed;
    const [runs, wickets] = scores[batting].split('/');
    const team = state.batting;
    const innings = state.phase === 'Second innings' || scene === 'over' ? 'Innings 2' : 'Innings 1';
    const chase = live
      ? `<p class="hero-chase">Need <b>${target - view().runs}</b> from <b>${totalBalls - view().balls}</b> balls<span>Target ${target}</span></p>`
      : `<p class="hero-chase">${esc(detail)}</p>`;
    const hero = `<section class="innings-hero cricket-hero" data-team="${team}" aria-label="Batting innings">
        <span class="sport-icon hero-mark" aria-hidden="true"></span>
        <p class="mono-label"><i class="dot" aria-hidden="true"></i>${esc(names[batting])}${live ? ' batting' : ''} · ${innings}</p>
        <div class="score-line"><strong class="hero-score score-figure">${esc(runs)}${wickets ? `<span>/${esc(wickets)}</span>` : ''}</strong>
          <span class="hero-meta"><b>${esc(inningsOvers[batting])}</b> / 20 ov</span></div>
        ${chase}
      </section>`;
    const sheetCard = `<section class="panel cricket-sheet" data-team="${other === 0 ? 'A' : 'B'}" aria-label="Innings facts">
        <div class="cricket-opposition"><span><i class="dot" aria-hidden="true"></i>${esc(names[other])}</span>
          <span><strong>${esc(scores[other])}</strong>${inningsOvers[other] === '—' ? '' : ` <small>${esc(inningsOvers[other])} ov</small>`}</span></div>
        ${live ? players(esc, team) : ''}
        ${live ? overStrip(esc) : ''}
      </section>`;
    let controls = '';
    if (live) controls = afterWicket ? `${stepper()}${whoStep(state, ctx)}` : pad(ctx, team);
    return `${hero}${sheetCard}${controls}
      ${utility(matchProgress(completed ? 'Match complete' : state.phase, live ? lastBall() : 'T20'))}`;
  }

  function lastBall() {
    const shown = view();
    const ball = shown.over.at(-1) ?? shown.previous.at(-1);
    return ball ? `Last ball ${ball.mark}` : 'T20';
  }

  function players(esc, batting) {
    // While step 2 is open, the players are still the ones at the crease before the wicket.
    const shown = current;
    if (!shown.tracking) return `<p class="cricket-untracked">${hasRoster ? 'Score only for this innings' : 'Score only · no player names'}</p>`;
    const [striker, partner] = shown.strike;
    const bowler = shown.bowlers[Math.floor((shown.balls - 96) / 6)] ?? shown.bowlers.at(-1);
    const batterFigure = (name) => `${shown.batters[name].runs} (${shown.batters[name].balls})`;
    return `<dl class="cricket-players" data-team="${batting}" aria-label="Current players">
      ${[['Striker', striker, batterFigure(striker)], ['Non-striker', partner, batterFigure(partner)],
        ['Bowler', bowler.name, `${bowler.wickets}–${bowler.runs} (${overs(bowler.balls)})`]].map(([role, name, figure]) => `<div>
          <dt>${role}</dt><dd>${esc(name)} <strong>${esc(figure)}</strong></dd>
        </div>`).join('')}
    </dl>`;
  }

  function overStrip(esc) {
    const shown = view();
    const last = shown.over.length === 0;
    const deliveries = last ? shown.previous : shown.over;
    const number = Math.floor(shown.balls / 6) + (last ? 0 : 1);
    const marks = deliveries.map(({ mark }) => `<li${mark.startsWith('W') ? ' class="pip-wicket"' :
      mark === '4' || mark === '6' ? ' class="pip-boundary"' : ''}>${esc(mark)}</li>`).join('');
    const spaces = last ? '' : '<li class="pip-empty" aria-hidden="true"></li>'.repeat(6 - shown.balls % 6);
    return `<div class="cricket-over" aria-label="${last ? 'Last completed over' : 'Current over'}">
      <p><b>Over ${number}</b><small>${runLabel(deliveries.reduce((sum, delivery) => sum + delivery.runs, 0))}</small></p>
      <ol aria-label="Deliveries">${marks}${spaces}</ol>
    </div>`;
  }

  function pad({ key, choice }, batting) {
    return `<section class="cricket-pad" data-team="${batting}" aria-labelledby="cricket-pad-label">
      ${choice || `<div class="pad-head"><h3 class="mono-label" id="cricket-pad-label"><i class="dot" aria-hidden="true"></i>Score this ball</h3>${current.freeHit ? '<span class="flag">Free hit</span>' : ''}</div>
      <div class="tap-grid three" role="group" aria-label="Runs">${runValues.map((runs) => `<button type="button"
        class="key tap-key${runs >= 4 ? ' boundary' : ''}" data-action="cricket-run-${runs}"
        aria-label="${runs === 0 ? 'Dot ball' : `Score ${runLabel(runs)}`}">${runs}</button>`).join('')}</div>
      <div class="act-row two">${key(current.freeHit ? 'Run out' : 'Wicket', 'cricket-wicket', { css: 'act-key danger' })}${key('Extras', 'cricket-extras', { css: 'act-key' })}</div>`}
    </section>`;
  }

  function stepper() {
    return `<ol class="steps" aria-label="Wicket steps"><li data-done><span>✓</span>Wicket</li>
      <li aria-current="step"><span>2</span>Who and how<small>Optional</small></li></ol>`;
  }

  // Step 2 reuses the dismissal choices. An open choice (caught, run out, new batter) replaces the default list.
  function whoStep(state, ctx) {
    const { esc, key, choiceContent } = ctx;
    const shown = view();
    const content = choiceContent ?? howOut(ctx);
    return `<section class="panel cricket-who" data-team="${state.batting}" data-choice-panel aria-labelledby="cricket-who-title">
      <div class="who-result"><span class="mono-label">Recorded</span><b>Wicket · ${esc(scoreText(shown))}</b><span>${esc(overs(shown.balls))} ov</span></div>
      <div class="who-head"><h2 id="cricket-who-title" class="panel-title" tabindex="-1">${esc(content.title)}</h2>
        ${choiceContent ? '<button type="button" class="text-key" data-action="close-choice">Back</button>' : ''}</div>
      <div class="who-body">${content.body}</div>
      ${key('Skip · keep score only', 'cricket-who-skip')}
    </section>`;
  }

  function howOut({ esc, key }) {
    return { title: 'How out?', body: `<p>${esc(current.strike[0])} on strike</p>
      <div class="two">${commonDismissals.map((type) => key(dismissals[type], `cricket-dismiss-${type}`)).join('')}</div>
      <button type="button" class="text-key more-link" data-action="cricket-more-dismissals">Stumped, hit wicket ›</button>` };
  }

  function sheet(action, state, ctx) {
    const { esc, key, rows } = ctx;
    const step = action.replace(/^cricket-/, '');
    if (step === 'scorecard') {
      const { names, scores, inningsOvers, detail } = summary(state, ctx);
      return { title: 'Scorecard', body: `<p>${esc(detail)}</p>${rows(names.map((name, index) => [name,
        inningsOvers[index] === '—' ? scores[index] : `${scores[index]} · ${inningsOvers[index]} ov`,
      ]))}` };
    }
    if (!live) return null;

    if (step === 'extras' && !afterWicket) {
      return { title: 'Extras', body: `<div class="cricket-extras" data-team="${state.batting}">
        <div class="two">${key('Wide +1', 'cricket-commit-extra-wide-0', { css: 'act-key' })}${key('No-ball +1', 'cricket-commit-extra-noball-0', { css: 'act-key' })}</div>
        <div class="two">${key('Byes', 'cricket-extra-bye', { css: 'act-key' })}${key('Leg-byes', 'cricket-extra-legbye', { css: 'act-key' })}</div>
        <button type="button" class="text-key more-link" data-action="cricket-extras-more">Wide or no-ball with runs ›</button>
      </div>` };
    }
    if (step === 'extras-more' && !afterWicket) {
      return { title: 'Wide or no-ball with runs', body: `<div class="two">
        ${key('Wide + runs', 'cricket-extra-wide', { css: 'act-key' })}${key('No-ball + bat runs', 'cricket-extra-noball', { css: 'act-key' })}
      </div>${key('Back to extras', 'cricket-extras')}` };
    }
    const extraType = step.replace(/^extra-/, '');
    if (Object.hasOwn(extras, extraType) && !afterWicket) {
      const penalty = extraType === 'wide' || extraType === 'noball';
      const label = extraType === 'noball' ? 'Runs off the bat' : penalty ? 'Additional wide runs' : 'Runs completed';
      return { title: extras[extraType], body: `<p>${penalty ? '+1 penalty run · No legal ball' : 'Counts as a legal ball'}</p>
        <section class="cricket-sheet-group" data-team="${state.batting}" aria-label="${label}"><h3 class="mono-label">${label}</h3><div class="tap-grid three">
          ${runValues.slice(1).map((runs) => `<button type="button" class="key tap-key" data-action="cricket-commit-extra-${extraType}-${runs}">${runs}</button>`).join('')}
        </div></section>${key('Back to extras', 'cricket-extras')}` };
    }

    // A free hit allows only a run out, and its completed runs belong to the score, so it is chosen in full first.
    if (step === 'wicket' && current.freeHit && !afterWicket) {
      wicketDraft = { out: current.strike[0], completed: 0, crossed: false };
      return chooseDismissal('runout', ctx);
    }
    if (step === 'more-dismissals' && afterWicket) {
      return { title: 'How out?', body: `<p>${esc(current.strike[0])} on strike</p>
        <div class="three">${Object.entries(dismissals).map(([type, label]) => key(label, `cricket-dismiss-${type}`)).join('')}</div>` };
    }
    if (!wicketDraft) return null;
    if (step.startsWith('dismiss-')) return chooseDismissal(step.slice('dismiss-'.length), ctx);
    if (step === 'crossed' || step === 'uncrossed') {
      wicketDraft.crossed = step === 'crossed';
      return replacement(ctx);
    }
    if (step === 'replace') return replacement(ctx);
    if (step === 'out-striker' || step === 'out-partner') wicketDraft.out = current.strike[step === 'out-striker' ? 0 : 1];
    else if (/^completed-[0-3]$/.test(step)) wicketDraft.completed = Number(step.at(-1));
    else return null;
    return runOutSheet(ctx);
  }

  function chooseDismissal(type, ctx) {
    if (!Object.hasOwn(dismissals, type)) return null;
    wicketDraft.type = type;
    if (type === 'runout') return runOutSheet(ctx);
    if (type === 'caught') return { title: 'Caught', body: `<p>Did the batters cross?</p><div class="two">
      ${ctx.key('Yes', 'cricket-crossed')}${ctx.key('No', 'cricket-uncrossed')}</div>` };
    return replacement(ctx);
  }

  function runOutSheet({ key }) {
    return { title: 'Run out', body: `${current.freeHit ? '<p>Free hit · Run out only</p>' : ''}
      ${current.tracking ? `<section class="cricket-sheet-group"><h3 class="mono-label">Who is out?</h3><div class="two">
        ${current.strike.map((name, index) => key(name, index === 0 ? 'cricket-out-striker' : 'cricket-out-partner', { pressed: wicketDraft.out === name })).join('')}
      </div></section>` : ''}
      <section class="cricket-sheet-group"><h3 class="mono-label">Runs completed</h3><div class="four">
        ${[0, 1, 2, 3].map((runs) => key(runs, `cricket-completed-${runs}`, { pressed: wicketDraft.completed === runs })).join('')}
      </div></section>${current.tracking ? key('Continue', 'cricket-replace', { css: 'primary' })
        : key('Record run out', 'cricket-commit-wicket', { css: 'danger' })}` };
  }

  function replacement({ esc, key }) {
    const { type, out, completed } = wicketDraft;
    const endsChase = matchOver(current.runs + completed, current.wickets + 1, current.balls + 1);
    const incoming = reserves.filter((name) => !Object.hasOwn(current.batters, name));
    const description = `<p>${esc(out)} · ${dismissals[type]}${completed ? ` · ${runLabel(completed)} completed` : ''}</p>`;
    return endsChase ? { title: 'Confirm wicket', body: `${description}${key('Record wicket', 'cricket-commit-wicket', { css: 'danger' })}` }
      : { title: 'New batter', body: `${description}<div class="two">${incoming.map((name) =>
        key(name, `cricket-commit-batter-${reserves.indexOf(name)}`),
      ).join('')}</div>${afterWicket ? '' : key('Record without a batter name', 'cricket-commit-wicket')}` };
  }

  function record({ runs = 0, extra, wicket, incoming, track = current.tracking }) {
    const before = current;
    history.push(before);
    current = structuredClone(before);
    const legal = extra !== 'wide' && extra !== 'noball';
    const offBat = !extra || extra === 'noball';
    const penalty = legal ? 0 : 1;
    const total = runs + penalty;
    current.runs += total;
    current.balls += Number(legal);
    current.wickets += Number(Boolean(wicket));
    current.freeHit = extra === 'noball' || (!legal && before.freeHit);
    current.tracking = track;
    if (track) {
      const striker = current.batters[before.strike[0]];
      const bowler = current.bowlers[Math.floor((before.balls - 96) / 6)];
      striker.balls += Number(legal);
      if (offBat) striker.runs += runs;
      bowler.balls += Number(legal);
      if (offBat || extra === 'wide') bowler.runs += total;
      if (wicket && wicket.type !== 'runout') bowler.wickets++;

      if (runs % 2 || wicket?.crossed) current.strike.reverse();
      if (incoming) {
        current.strike[current.strike.indexOf(wicket.out)] = incoming;
        current.batters[incoming] = { runs: 0, balls: 0 };
      }
    }

    const mark = wicket ? runs ? `W+${runs}` : 'W' : extra === 'wide' ? `${total}wd` : extra === 'noball' ? `${total}nb`
      : extra === 'bye' ? `${runs}b` : extra === 'legbye' ? `${runs}lb` : String(runs);
    current.over.push({ mark, runs: total });
    if (legal && current.balls % 6 === 0) {
      current.previous = current.over;
      current.over = [];
      if (track) current.strike.reverse();
    }
    wicketDraft = null;
  }

  function act(action) {
    if (!live) return false;
    if (afterWicket) {
      const batter = /^cricket-commit-batter-([0-5])$/.exec(action);
      if (action === 'cricket-who-skip') {
        // Keep the score-only wicket recorded in step 1. Player figures pause for this innings.
        history.push(current);
        current = afterWicket;
        afterWicket = null;
        wicketDraft = null;
        return true;
      }
      if (wicketDraft?.type && (batter || action === 'cricket-commit-wicket')) {
        const incoming = batter ? reserves[Number(batter[1])] : null;
        const { wickets, balls, runs } = current;
        const keepTracking = Boolean(incoming) || matchOver(runs + wicketDraft.completed, wickets + 1, balls + 1);
        afterWicket = null;
        record({ runs: wicketDraft.completed, wicket: wicketDraft, incoming, track: keepTracking });
        return true;
      }
      return false;
    }
    const run = /^cricket-run-([0-46])$/.exec(action);
    const extra = /^cricket-commit-extra-(wide|noball|bye|legbye)-([0-46])$/.exec(action);
    const batter = /^cricket-commit-batter-([0-5])$/.exec(action);
    if (run) record({ runs: Number(run[1]) });
    else if (extra) record({ extra: extra[1], runs: Number(extra[2]) });
    else if (action === 'cricket-wicket' && !current.freeHit) {
      const tracked = current.tracking && hasRoster;
      record({ wicket: {}, track: false });
      if (tracked) {
        afterWicket = current;
        current = history.pop();
        wicketDraft = { out: current.strike[0], completed: 0, crossed: false };
      }
    } else if (wicketDraft?.type && (batter || action === 'cricket-commit-wicket')) {
      const incoming = batter ? reserves[Number(batter[1])] : null;
      const { wickets, balls, runs } = current;
      const { completed } = wicketDraft;
      const keepTracking = current.tracking && (Boolean(incoming) || matchOver(runs + completed, wickets + 1, balls + 1));
      record({ runs: completed, wicket: wicketDraft, incoming, track: keepTracking });
    } else return false;
    return true;
  }

  function undo() {
    if (afterWicket) {
      // `current` already holds the ball before the wicket.
      afterWicket = null;
      wicketDraft = null;
      return true;
    }
    if (!history.length) return false;
    current = history.pop();
    wicketDraft = null;
    return true;
  }

  function announcement(state, ctx) {
    const { batting, names, scores, inningsOvers, detail } = summary(state, ctx);
    return `${names[batting]} ${scores[batting]} after ${inningsOvers[batting]} overs. ${detail}.`;
  }

  return { board, sheet, reset, act, canUndo: () => history.length > 0 || Boolean(afterWicket), undo, announcement };
})();
