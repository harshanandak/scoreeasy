const cricketPreview = (() => {
  const runValues = [0, 1, 2, 3, 4, 6];
  const extras = { wide: 'Wide', noball: 'No-ball', bye: 'Bye', legbye: 'Leg-bye' };
  const dismissals = { bowled: 'Bowled', caught: 'Caught', lbw: 'LBW', runout: 'Run out', stumped: 'Stumped', hitwicket: 'Hit wicket' };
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
  reset();

  function reset() {
    current = {
      runs: 120, wickets: 3, balls: 96, freeHit: false, tracking: true,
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
    const batting = state.batting === 'A' ? 0 : 1;
    const other = 1 - batting;
    const names = ctx.names();
    const completed = ctx.scene === 'over' || (ctx.scene === 'mid' && matchOver(current.runs, current.wickets, current.balls));
    const scores = state.score.slice();
    const inningsOvers = state.overs.slice();
    if (ctx.scene === 'mid') {
      scores[batting] = scoreText(current);
      inningsOvers[batting] = overs(current.balls);
    }
    const detail = completed
      ? result(...scores[batting].split('/').map(Number), oversBalls(inningsOvers[batting]))
      : ctx.scene === 'mid' ? `Need ${target - current.runs} from ${totalBalls - current.balls} balls`
        : `${names[other]} target ${target}`;
    return { batting, other, names, scores, inningsOvers, detail, completed };
  }

  function board(state, ctx) {
    const { scene, esc, key, choice, utility, matchProgress } = ctx;
    const { batting, other, names, scores, inningsOvers, detail, completed } = summary(state, ctx);
    live = scene === 'mid' && !completed;
    const [runs, wickets] = scores[batting].split('/');
    return `<section class="innings-hero cricket-hero" data-team="${state.batting}" aria-label="Batting innings">
        <h2>${esc(names[batting])}${live ? ' batting' : ''}</h2>
        <div class="score-line"><strong class="hero-score score-figure">${esc(runs)}<span>/${esc(wickets)}</span></strong>
          <span class="hero-meta">${esc(inningsOvers[batting])} / 20 overs</span></div>
      </section>
      <section class="panel scorer-status cricket-chase" data-team="${state.batting}" aria-label="Innings status">
        <strong class="scorer-status-label">${esc(detail)}</strong>${live ? `<span class="scorer-status-value">Target ${target}</span>` : ''}
      </section>
      <section class="panel cricket-opposition" aria-label="Other innings" data-team="${other === 0 ? 'A' : 'B'}">
        <span><i class="dot" aria-hidden="true"></i>${esc(names[other])}</span>
        <span><strong>${esc(scores[other])}</strong>${inningsOvers[other] === '—' ? '' : ` <small>${esc(inningsOvers[other])} ov</small>`}</span>
      </section>
      ${live ? `${players(esc, state.batting)}${overStrip(esc, state.batting)}${choice || pad(key, state.batting)}` : ''}
      ${utility(matchProgress(completed ? 'Match complete' : state.phase, 'T20'))}`;
  }

  function players(esc, batting) {
    if (!current.tracking) return `<div class="panel cricket-untracked">Score-only mode</div>`;
    const [striker, partner] = current.strike;
    const bowler = current.bowlers[Math.floor((current.balls - 96) / 6)];
    const batterFigure = (name) => `${current.batters[name].runs} (${current.batters[name].balls})`;
    return `<dl class="panel cricket-players" data-team="${batting}" aria-label="Current players">
      ${[['Striker', striker, batterFigure(striker)], ['Non-striker', partner, batterFigure(partner)],
        ['Bowler', bowler.name, `${bowler.wickets}–${bowler.runs} (${overs(bowler.balls)})`]].map(([role, name, figure]) => `<div>
          <dt>${role}</dt><dd>${esc(name)} <strong>${esc(figure)}</strong></dd>
        </div>`).join('')}
    </dl>`;
  }

  function overStrip(esc, batting) {
    const last = current.over.length === 0;
    const deliveries = last ? current.previous : current.over;
    const number = Math.floor(current.balls / 6) + (last ? 0 : 1);
    const marks = deliveries.map(({ mark }) => `<li${mark.startsWith('W') ? ' class="cricket-pip-wicket"' :
      mark === '4' || mark === '6' ? ' class="cricket-pip-boundary"' : ''}>${esc(mark)}</li>`).join('');
    const spaces = last ? '' : '<li class="cricket-pip-empty" aria-hidden="true"></li>'.repeat(6 - current.balls % 6);
    return `<section class="panel cricket-over" data-team="${batting}" aria-label="${last ? 'Last completed over' : 'Current over'}">
      <div><h2>Over ${number}</h2><small>${runLabel(deliveries.reduce((sum, delivery) => sum + delivery.runs, 0))}</small></div>
      <ol aria-label="Deliveries">${marks}${spaces}</ol>
    </section>`;
  }

  function pad(key, batting) {
    return `<section class="cricket-pad" data-team="${batting}" aria-labelledby="cricket-pad-label">
      <div class="cricket-pad-head"><h2 id="cricket-pad-label">Score this ball</h2>${current.freeHit ? '<span class="flag">Free hit</span>' : ''}</div>
      <div class="three cricket-runs" role="group" aria-label="Runs">${runValues.map((runs) => `<button type="button"
        class="key ${runs >= 4 ? 'scoring-fill' : 'scoring-accent'}" data-action="cricket-run-${runs}"
        aria-label="${runs === 0 ? 'Dot ball' : `Score ${runLabel(runs)}`}">${runs}</button>`).join('')}</div>
      <div class="two">${key(current.freeHit ? 'Run out' : 'Wicket', 'cricket-wicket', { css: 'danger' })}${key('Extras', 'cricket-extras')}</div>
    </section>`;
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

    if (step === 'extras') {
      return { title: 'Extras', body: `<div class="two cricket-extras" data-team="${state.batting}">
        ${key('+1 Wide', 'cricket-commit-extra-wide-0', { css: 'scoring-accent' })}
        ${key('+1 No-ball', 'cricket-commit-extra-noball-0', { css: 'scoring-accent' })}
        ${key('Wide + more runs', 'cricket-extra-wide')}${key('No-ball + bat runs', 'cricket-extra-noball')}
        ${key('Byes', 'cricket-extra-bye')}${key('Leg-byes', 'cricket-extra-legbye')}
      </div>` };
    }
    const extraType = step.replace(/^extra-/, '');
    if (Object.hasOwn(extras, extraType)) {
      const penalty = extraType === 'wide' || extraType === 'noball';
      const label = extraType === 'noball' ? 'Runs off the bat' : penalty ? 'Additional wide runs' : 'Runs completed';
      return { title: extras[extraType], body: `<p>${penalty ? '+1 penalty run · No legal ball' : 'Counts as a legal ball'}</p>
        <section class="cricket-sheet-group" aria-label="${label}"><h3>${label}</h3><div class="three">
          ${runValues.slice(1).map((runs) => key(runs, `cricket-commit-extra-${extraType}-${runs}`)).join('')}
        </div></section>${key('Back to extras', 'cricket-extras')}` };
    }

    if (step === 'wicket') {
      wicketDraft = { out: current.strike[0], completed: 0, crossed: false };
      if (current.freeHit) return chooseDismissal('runout', ctx);
      return { title: 'Wicket', body: `<div class="cricket-sheet-group">
        ${key('Record wicket · score only', 'cricket-commit-score-wicket', { css: 'danger' })}
        ${current.tracking ? `<p>Score-only mode stops updating player figures for this innings.</p>
          ${key('Track dismissal', 'cricket-tracked-wicket')}` : '<p>Records one wicket and one legal ball.</p>'}
      </div>` };
    }
    if (step === 'tracked-wicket' && current.tracking && !current.freeHit) {
      wicketDraft = { out: current.strike[0], completed: 0, crossed: false };
      return { title: 'How out?', body: `<p>${esc(current.strike[0])} on strike</p>
        <div class="three">${Object.entries(dismissals).map(([type, label]) => key(label, `cricket-dismiss-${type}`)).join('')}</div>
        ${key('Back to wicket', 'cricket-wicket')}` };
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
      ${ctx.key('Yes', 'cricket-crossed')}${ctx.key('No', 'cricket-uncrossed')}</div>${ctx.key('Back to dismissal types', 'cricket-tracked-wicket')}` };
    return replacement(ctx);
  }

  function runOutSheet({ key }) {
    return { title: 'Run out', body: `${current.freeHit ? '<p>Free hit · Run out only</p>' : ''}
      ${current.tracking ? `<section class="cricket-sheet-group"><h3>Who is out?</h3><div class="two">
        ${current.strike.map((name, index) => key(name, index === 0 ? 'cricket-out-striker' : 'cricket-out-partner', { pressed: wicketDraft.out === name })).join('')}
      </div></section>` : ''}
      <section class="cricket-sheet-group"><h3>Runs completed</h3><div class="four">
        ${[0, 1, 2, 3].map((runs) => key(runs, `cricket-completed-${runs}`, { pressed: wicketDraft.completed === runs })).join('')}
      </div></section>${current.tracking ? `<div class="${current.freeHit ? 'cricket-sheet-group' : 'two'}">
        ${current.freeHit ? '' : key('Dismissal types', 'cricket-tracked-wicket')}${key('Continue', 'cricket-replace')}
      </div>` : key('Record run out', 'cricket-commit-wicket', { css: 'danger' })}` };
  }

  function replacement({ esc, key }) {
    const { type, out, completed } = wicketDraft;
    const endsChase = matchOver(current.runs + completed, current.wickets + 1, current.balls + 1);
    const incoming = reserves.filter((name) => !Object.hasOwn(current.batters, name));
    const description = `<p>${esc(out)} · ${dismissals[type]}${completed ? ` · ${runLabel(completed)} completed` : ''}</p>`;
    return endsChase ? { title: 'Confirm wicket', body: `${description}${key('Record wicket', 'cricket-commit-wicket', { css: 'danger' })}` }
      : { title: 'New batter', body: `${description}<div class="two">${incoming.map((name) =>
        key(name, `cricket-commit-batter-${reserves.indexOf(name)}`),
      ).join('')}</div>${key('Record without a replacement name', 'cricket-commit-wicket')}` };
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
    const run = /^cricket-run-([0-46])$/.exec(action);
    const extra = /^cricket-commit-extra-(wide|noball|bye|legbye)-([0-46])$/.exec(action);
    const batter = /^cricket-commit-batter-([0-5])$/.exec(action);
    if (run) record({ runs: Number(run[1]) });
    else if (extra) record({ extra: extra[1], runs: Number(extra[2]) });
    else if (action === 'cricket-commit-score-wicket' && !current.freeHit) record({ wicket: {}, track: false });
    else if (wicketDraft?.type && (batter || action === 'cricket-commit-wicket')) {
      const incoming = batter ? reserves[Number(batter[1])] : null;
      const { wickets, balls, runs } = current;
      const { completed } = wicketDraft;
      const keepTracking = current.tracking && (Boolean(incoming) || matchOver(runs + completed, wickets + 1, balls + 1));
      record({ runs: completed, wicket: wicketDraft, incoming, track: keepTracking });
    } else return false;
    return true;
  }

  function undo() {
    if (!history.length) return false;
    current = history.pop();
    wicketDraft = null;
    return true;
  }

  function announcement(state, ctx) {
    const { batting, names, scores, inningsOvers, detail } = summary(state, ctx);
    return `${names[batting]} ${scores[batting]} after ${inningsOvers[batting]} overs. ${detail}.`;
  }

  return { board, sheet, reset, act, canUndo: () => history.length > 0, undo, announcement };
})();
