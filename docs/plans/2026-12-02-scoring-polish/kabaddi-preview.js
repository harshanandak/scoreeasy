const kabaddiPreview = (() => {
  const slots = 7;
  const raidSeconds = 30;
  const rosters = [
    ['A. Kumar', 'M. Raj', 'V. Ramesh', 'S. Mani', 'K. Selvan', 'P. Babu', 'D. Ravi'],
    ['R. Patil', 'A. Jadhav', 'S. Yadav', 'V. Pawar', 'N. Shinde', 'K. More', 'P. Naik'],
  ];
  const outcomes = { safe: 'Back safe', tackled: 'Tackled', out: 'Raider out' };
  const sideIndex = (side) => side === 'A' ? 0 : 1;
  const opposite = (side) => side === 'A' ? 'B' : 'A';
  const availableDefenders = (state) => state.onMat[sideIndex(opposite(state.raider))];
  const emptyDraft = () => ({ mode: 'touch', count: 0, marks: [], bonus: false });
  let draft = emptyDraft();
  let pending = null;
  let committed = null;
  // Step 1 records the outcome and the score. Step 2 ("who and how") is optional and only exists with a roster.
  let stage = 'outcome';
  let outcome = null;
  let hasRoster = true;

  function reset({ roster = hasRoster } = {}) {
    hasRoster = roster;
    draft = emptyDraft();
    pending = null;
    committed = null;
    stage = 'outcome';
    outcome = null;
  }

  // The sample is one ordinary raid from seven on each mat, with no do-or-die.
  function raidResult(result, state) {
    const raiding = sideIndex(state.raider);
    const defending = 1 - raiding;
    const stepped = draft.marks.filter(({ kind }) => kind === 'out');
    // Step 1 gives the count, step 2 may name more touches than were counted.
    const touched = Math.max(draft.count, draft.marks.length - stepped.length);
    const safe = result === 'safe';
    const defendersOut = stepped.length + (safe ? touched : 0);
    const allOut = defendersOut === state.onMat[defending];
    const revived = !safe && stepped.length && !allOut ? rosters[defending][stepped[0].index] : '';
    const onMat = [...state.onMat];
    onMat[raiding] -= Number(!safe);
    onMat[defending] = allOut ? slots : onMat[defending] - defendersOut;
    if (revived) onMat[defending] += 1;

    const points = [0, 0];
    points[raiding] = defendersOut + Number(draft.bonus) + (allOut ? 2 : 0);
    points[defending] = Number(!safe);
    return {
      label: safe && !defendersOut && !draft.bonus ? 'Empty raid' : outcomes[result],
      points, onMat, allOut, revived, ignoredTouches: safe ? 0 : touched,
      namedOut: draft.marks.filter(({ kind }) => safe || kind === 'out').map(({ index }) => rosters[defending][index]),
      score: state.score.map((total, index) => Number(total) + points[index]),
    };
  }

  function ring(state, live) {
    const seconds = Number(state.raid);
    const length = 2 * Math.PI * 26;
    const filled = live ? length * seconds / raidSeconds : 0;
    return `<span class="kb-ring" data-team="${state.raider}" aria-hidden="true">
      <svg viewBox="0 0 62 62"><circle class="kb-ring-track" cx="31" cy="31" r="26"/>
        ${live ? `<circle class="kb-ring-arc" cx="31" cy="31" r="26" stroke-dasharray="${filled.toFixed(1)} ${length.toFixed(1)}"/>` : ''}
        <circle class="kb-ring-disc" cx="31" cy="31" r="21"/></svg>
      <span class="kb-ring-in">${live ? `<b>${seconds}</b>` : '<span class="sport-icon"></span>'}</span>
    </span>`;
  }

  // The shipped k5 strip joined into one scoreboard: both team cards, with the raid ring, match clock and half
  // either in a notch cut into the bottom edge (notch) or framed between the teams (frame).
  function strip(state, { esc, names, scene, stripShape = 'notch' }) {
    const live = scene === 'mid' && stage === 'outcome' && !committed;
    const cards = names().map((name, index) => {
      const score = (committed?.score ?? state.score)[index];
      const onMat = (committed?.onMat ?? state.onMat)?.[index];
      const team = index === 0 ? 'A' : 'B';
      const raiding = scene === 'mid' && (committed ? opposite(state.raider) : state.raider) === team;
      const cue = state.winner === team ? 'Winner' : raiding ? committed ? 'Raids next' : 'Raiding' : '';
      return `<section class="kb-card" data-team="${team}" aria-label="${esc(`${name} ${score}${cue ? `, ${cue.toLowerCase()}` : ''}`)}">
        <h2>${raiding ? '<span class="sport-icon" aria-hidden="true"></span>' : ''}<span>${esc(name)}</span></h2>
        <strong class="score-figure">${esc(score)}</strong>
        ${onMat === undefined ? `<p class="kb-cue">${esc(cue)}</p>` : `<p><b>${onMat}</b> on mat</p><div class="kb-pips" aria-hidden="true">
          ${Array.from({ length: slots }, (_, i) => `<i${i < onMat ? ' class="on"' : ''}></i>`).join('')}</div>`}
      </section>`;
    });
    const clock = state.clock ? `<span class="kb-clock">${esc(state.clock)}</span>` : '';
    return `<div class="kb-strip" data-shape="${stripShape}" role="group" aria-label="Match score">
      ${cards[0]}
      <div class="kb-mid" ${live ? `role="timer" aria-label="${esc(state.raid)} seconds left in the raid"` : ''}>
        ${ring(state, live)}${clock}<small>${esc(state.phase)}</small>
      </div>
      ${cards[1]}
    </div>`;
  }

  function stepper(active) {
    const steps = [['Outcome', 'outcome'], ['Who and how', 'who']];
    return `<ol class="steps" aria-label="Raid steps">${steps.map(([label, id], index) => {
      const done = id === 'outcome' ? stage !== 'outcome' : stage === 'done';
      return `<li${active === id ? ' aria-current="step"' : ''}${done ? ' data-done' : ''}><span>${done ? '✓' : index + 1}</span>${label}${id === 'who' ? '<small>Optional</small>' : ''}</li>`;
    }).join('')}</ol>`;
  }

  function awardLine(result, { names }) {
    return result.points.map((points, index) => points ? `${names()[index]} +${points}` : '').filter(Boolean).join(' · ') || 'No points';
  }

  function outcomeStep(state, ctx) {
    const { esc, key, sideName, choice } = ctx;
    const defending = opposite(state.raider);
    return `<section class="kb-pad" data-team="${state.raider}" aria-label="Raid outcome">
      ${choice || `<div class="pad-group">
        <div class="pad-head"><h2 class="pad-title">${esc(sideName(state.raider))} raid</h2>
          <button type="button" class="chip-toggle" data-action="kabaddi-bonus" aria-pressed="${draft.bonus}">Bonus +1</button></div>
        <h3 class="mono-label" id="kb-points"><i class="dot" aria-hidden="true"></i>Touches · back safe</h3>
        <div class="tap-row three" role="group" aria-labelledby="kb-points">
          ${['1', '2'].map((count) => `<button type="button" class="key tap-key" data-action="kabaddi-quick-${count}" title="${count === '1' ? 'One touch' : 'Two touches'}, back safe">+${count}</button>`).join('')}
          <button type="button" class="key tap-key" data-action="kabaddi-counts" title="Three or more touches, back safe">3+</button>
        </div>
      </div>
      <div class="pad-group">
        <h3 class="mono-label" id="kb-ended">Or the raid ended</h3>
        <div class="act-row three" role="group" aria-labelledby="kb-ended">
          ${key('Empty raid', 'kabaddi-result-safe', { css: 'act-key' })}
          ${key('Tackled', 'kabaddi-result-tackled', { css: 'act-key scoring-accent', team: defending })}
          ${key('Raider out', 'kabaddi-result-out', { css: 'act-key scoring-accent', team: defending })}
        </div>
      </div>`}
    </section>`;
  }

  // Step 2 reuses the defender-marking roster. Marks only name players, unless they change the rules result.
  function whoStep(state, ctx) {
    const { esc, key, sideName } = ctx;
    const defending = opposite(state.raider);
    const players = rosters[sideIndex(defending)];
    const needed = outcome === 'safe' ? draft.count : 0;
    const touches = draft.marks.filter(({ kind }) => kind === 'touch').length;
    const hint = outcome === 'safe'
      ? needed ? `${touches} of ${needed} ${needed === 1 ? 'touch' : 'touches'} named` : 'Mark who stepped out'
      : 'Touches do not score on a failed raid. A defender who stepped out still counts.';
    return `<section class="panel kb-who" data-team="${defending}" data-choice-panel aria-labelledby="kb-who-title">
      <div class="who-result"><span class="mono-label">Recorded</span>
        <b>${esc(committed.label)}</b><span class="who-award">${esc(awardLine(committed, ctx))}${committed.allOut ? ' · All out' : ''}</span></div>
      <h3 class="mono-label" id="kb-who-title">${esc(sideName(defending))} on the mat</h3>
      <div class="segmented" role="group" aria-label="What a tap marks">
        ${key('Touched', 'kabaddi-mode-touch', { pressed: draft.mode === 'touch' })}
        ${key('Stepped out', 'kabaddi-mode-out', { pressed: draft.mode === 'out' })}
      </div>
      <div class="kb-roster" role="group" aria-label="Defenders on the mat">
        ${players.map((name, index) => {
          const mark = draft.marks.find(({ index: slot }) => slot === index);
          const status = mark?.kind === 'touch' ? 'Touched' : mark ? 'Stepped out' : '';
          return `<button type="button" class="key kb-player" data-action="kabaddi-mark-${index}" aria-pressed="${Boolean(mark)}">
            <b>${esc(name)}</b>${status ? `<small>${status}</small>` : ''}</button>`;
        }).join('')}
      </div>
      <p class="kb-who-hint">${esc(hint)}</p>
      <div class="two">${key('Skip', 'kabaddi-who-skip')}${key('Done', 'kabaddi-who-done', { css: 'primary' })}</div>
    </section>`;
  }

  function doneStep(state, ctx) {
    const { esc, sideName } = ctx;
    return `<section class="panel kb-status" data-team="${state.raider}">
      <span class="mono-label">Raid recorded</span>
      <h2 class="panel-title">${esc(committed.allOut ? 'All out' : committed.label)}</h2>
      <p role="status">${esc(awardLine(committed, ctx))}</p>
      ${committed.namedOut.length ? `<p>${esc(committed.namedOut.join(', '))} ${committed.allOut ? 'out, then restored' : 'out'}.${committed.revived ? ` ${esc(committed.revived)} returns.` : ''}</p>` : ''}
      <p>${esc(sideName(opposite(state.raider)))} raid next. Undo reopens this raid.</p>
      ${hasRoster ? '<button type="button" class="text-key kb-edit" data-action="kabaddi-who-edit">Edit who and how</button>' : ''}
    </section>`;
  }

  function board(state, ctx) {
    const { scene, esc, utility, matchProgress } = ctx;
    hasRoster = ctx.roster;
    let controls;
    if (scene !== 'mid') {
      controls = `<section class="panel kb-status"><span class="mono-label">${esc(state.phase)}</span><p>${esc(state.detail)}</p></section>`;
    } else if (stage === 'outcome') {
      controls = `${hasRoster ? stepper('outcome') : ''}${outcomeStep(state, ctx)}`;
    } else if (stage === 'who') {
      controls = `${stepper('who')}${whoStep(state, ctx)}`;
    } else {
      controls = doneStep(state, ctx);
    }
    const last = scene === 'mid' ? matchProgress('Last raid', committed ? committed.label : 'None yet') : matchProgress(state.phase, '');
    return `${strip(state, ctx)}${controls}${utility(last)}`;
  }

  function confirmation(state, ctx) {
    const { esc, key, rows, names } = ctx;
    pending = raidResult('safe', state);
    const { points, score } = pending;
    const changes = names().map((name, index) => [name, points[index] ? `+${points[index]} → ${score[index]}` : String(score[index])]);
    return {
      title: 'All out',
      body: `<div class="kb-sheet" data-team="${state.raider}">
        <p>${esc(awardLine(pending, ctx))}. Every defender is out, then the mat is restored.</p>
        ${rows(changes)}
        <div class="two">${key('Back to counts', 'kabaddi-counts')}${key('Confirm raid', 'kabaddi-confirm', { css: 'primary' })}</div>
      </div>`,
    };
  }

  function sheet(action, state, ctx) {
    const { scene, key, names, rows } = ctx;
    if (action === 'scorecard' && committed) {
      return { title: 'Scorecard', body: rows(names().map((name, index) => [name, committed.score[index]])) };
    }
    if (scene !== 'mid' || stage !== 'outcome') return null;
    const available = availableDefenders(state);
    if (action === 'kabaddi-counts') {
      pending = null;
      return {
        title: 'Touches · back safe',
        body: `<div class="kb-sheet" data-team="${state.raider}">
          <div class="tap-row three" role="group" aria-label="Touch count">
            ${Array.from({ length: available - 3 }, (_, i) => i + 3).map((count) =>
              `<button type="button" class="key tap-key" data-action="kabaddi-count-${count}" title="${count} touches">+${count}</button>`).join('')}
          </div>
          ${key(`All ${available} touched · all out`, `kabaddi-count-${available}`, { css: 'act-key' })}
        </div>`,
      };
    }
    if (action === `kabaddi-count-${available}`) {
      draft = { ...draft, count: available };
      return confirmation(state, ctx);
    }
    return null;
  }

  function record(result, state) {
    outcome = result;
    committed = raidResult(result, state);
    stage = hasRoster ? 'who' : 'done';
    pending = null;
  }

  function act(action, state, { scene }) {
    if (scene !== 'mid') return false;
    if (stage === 'outcome') {
      if (action === 'kabaddi-bonus') {
        draft.bonus = !draft.bonus;
        return true;
      }
      if (action === 'kabaddi-confirm' && pending) {
        record('safe', state);
        return true;
      }
      const count = /^kabaddi-(?:quick-([12])|count-([3-7]))$/.exec(action);
      const result = /^kabaddi-result-(safe|tackled|out)$/.exec(action);
      if (!count && !result) return false;
      const touches = count ? Number(count[1] || count[2]) : 0;
      if (touches >= availableDefenders(state)) return false;
      draft = { ...draft, count: touches, marks: [] };
      record(result?.[1] ?? 'safe', state);
      return true;
    }
    if (stage === 'who') {
      if (action === 'kabaddi-mode-touch' || action === 'kabaddi-mode-out') {
        draft.mode = action.slice('kabaddi-mode-'.length);
      } else if (/^kabaddi-mark-[0-6]$/.test(action)) {
        const index = Number(action.slice(-1));
        const previous = draft.marks.findIndex(({ index: slot }) => slot === index);
        const mark = { index, kind: draft.mode };
        if (previous < 0) draft.marks.push(mark);
        else if (draft.marks[previous].kind === draft.mode) draft.marks.splice(previous, 1);
        else draft.marks[previous] = mark;
      } else if (action === 'kabaddi-who-skip') {
        draft.marks = [];
        stage = 'done';
      } else if (action === 'kabaddi-who-done') {
        stage = 'done';
      } else {
        return false;
      }
      committed = raidResult(outcome, state);
      return true;
    }
    if (action === 'kabaddi-who-edit' && hasRoster) {
      stage = 'who';
      return true;
    }
    return false;
  }

  function announcement(state, ctx) {
    const score = committed?.score ?? state.score;
    return `${ctx.names().map((name, index) => `${name} ${score[index]}`).join(', ')}.`;
  }

  return { board, sheet, reset, act, announcement, canUndo: () => Boolean(committed), undo: () => reset() };
})();
