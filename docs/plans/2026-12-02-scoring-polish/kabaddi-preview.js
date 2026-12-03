const kabaddiPreview = (() => {
  const slots = 7;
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

  function reset() {
    draft = emptyDraft();
    pending = null;
    committed = null;
  }

  // The sample is one ordinary raid from seven on each mat, with no do-or-die.
  function raidResult(outcome, state) {
    const raiding = sideIndex(state.raider);
    const defending = 1 - raiding;
    const stepped = draft.marks.filter(({ kind }) => kind === 'out');
    const touched = draft.count || draft.marks.length - stepped.length;
    const safe = outcome === 'safe';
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
      label: safe && !defendersOut && !draft.bonus ? 'Empty raid' : outcomes[outcome],
      points, onMat, allOut, revived, ignoredTouches: safe ? 0 : touched,
      namedOut: draft.marks.filter(({ kind }) => safe || kind === 'out').map(({ index }) => rosters[defending][index]),
      score: state.score.map((total, index) => Number(total) + points[index]),
    };
  }

  function scores(state, { esc, names, scene }) {
    return `<div class="kb-preview-scores" role="group" aria-label="Match score">
      ${names().map((name, index) => {
        const score = (committed?.score ?? state.score)[index];
        const onMat = (committed?.onMat ?? state.onMat)?.[index];
        const team = index === 0 ? 'A' : 'B';
        const cue = state.winner === team ? 'Winner' : scene === 'mid' && committed && opposite(state.raider) === team ? 'Raids next' : '';
        return `<section class="kb-preview-team" data-team="${team}" aria-label="${esc(name)}">
          <h2>${esc(name)}</h2><strong class="score-figure">${esc(score)}</strong>
          ${onMat === undefined ? '' : `<p>${onMat} on mat</p><div class="kb-preview-pips" aria-hidden="true">
            ${Array.from({ length: slots }, (_, i) => `<i${i < onMat ? ' class="on"' : ''}></i>`).join('')}</div>`}
          ${cue ? `<span class="kb-preview-cue">${cue}</span>` : ''}
        </section>`;
      }).join('')}
    </div>`;
  }

  function awardLine(result, { names }) {
    return result.points.map((points, index) => points ? `${names()[index]} +${points}` : '').filter(Boolean).join(' · ') || 'No points';
  }

  function board(state, ctx) {
    const { scene, esc, key, choice, sideName, utility, matchProgress } = ctx;
    let controls;
    if (scene !== 'mid') {
      controls = `<section class="panel kb-preview-status"><p>${esc(state.detail)}</p></section>`;
    } else if (committed) {
      controls = `<section class="panel kb-preview-status"><h2 class="panel-title">${esc(committed.label)}</h2>
        <p role="status">${esc(awardLine(committed, ctx))}${committed.allOut ? ' · All out' : ''}</p>
        <p>${esc(sideName(opposite(state.raider)))} raid next. Use Undo to try another result.</p></section>`;
    } else {
      controls = `<section class="kb-preview-pad" data-team="${state.raider}" aria-label="Raid controls">
        <header class="panel scorer-status kb-preview-raid-head">
          <h2 class="scorer-status-label">${esc(sideName(state.raider))} raid</h2>
          <span class="scorer-status-value kb-preview-raid-clock" role="timer" aria-label="${esc(state.raid)} seconds left in the raid">${esc(state.raid)}<small>s</small></span>
        </header>
        ${choice || `<div class="kb-preview-controls">
          <div class="kb-preview-control-group">
            <h3 id="kb-quick-touch">Quick touch · back safe</h3>
            <div class="three" role="group" aria-labelledby="kb-quick-touch">
              ${key('+1', 'kabaddi-quick-1', { css: 'kb-preview-touch scoring-fill', title: 'One touch, back safe' })}
              ${key('+2', 'kabaddi-quick-2', { css: 'kb-preview-touch scoring-fill', title: 'Two touches, back safe' })}
              ${key('3+', 'kabaddi-counts', { css: 'kb-preview-touch scoring-accent', title: 'Three or more touches, back safe' })}
            </div>
          </div>
          <div class="kb-preview-control-group">
            <h3 id="kb-other-outcome">Other outcomes</h3>
            <div class="three" role="group" aria-labelledby="kb-other-outcome">
              ${key('Empty raid', 'kabaddi-result-safe')}
              ${key('Tackled', 'kabaddi-result-tackled', { css: 'scoring-accent', team: opposite(state.raider) })}
              ${key('Raider out', 'kabaddi-result-out', { css: 'scoring-accent', team: opposite(state.raider) })}
            </div>
          </div>
          <button type="button" class="key kb-preview-roster-link" data-action="kabaddi-roster">
            <span><b>Mark defenders</b><small>Named touches, step-outs or bonus</small></span><span aria-hidden="true">›</span>
          </button>
        </div>`}
      </section>`;
    }
    return `${scores(state, ctx)}${controls}${utility(matchProgress(state.phase, state.clock ? `${state.clock} left` : ''))}`;
  }

  function rosterSheet(state, { esc, key, sideName }) {
    const defending = opposite(state.raider);
    const players = rosters[sideIndex(defending)];
    const marks = players.map((name, index) => {
      const mark = draft.marks.find(({ index: slot }) => slot === index);
      const status = mark?.kind === 'touch' ? 'Touched' : mark ? 'Stepped out' : '';
      return `<button type="button" class="key kb-preview-player" data-action="kabaddi-mark-${index}" aria-pressed="${Boolean(mark)}">
        <b>${esc(name)}</b>${status ? `<small>${status}</small>` : ''}
      </button>`;
    }).join('');
    return {
      title: 'Mark defenders',
      body: `<div class="kb-preview-sheet" data-team="${defending}">
        <p>${esc(sideName(defending))} on the mat</p>
        <div class="two" role="group" aria-label="Mark type">
          ${key('Touched', 'kabaddi-mode-touch', { pressed: draft.mode === 'touch' })}
          ${key('Stepped out', 'kabaddi-mode-out', { pressed: draft.mode === 'out' })}
        </div>
        <div class="kb-preview-roster" role="group" aria-label="Defenders on the mat">
          ${marks}${key('Bonus before contact', 'kabaddi-bonus', { pressed: draft.bonus })}
        </div>
        <h3 id="kb-roster-outcome">How did the raid end?</h3>
        <div class="three" role="group" aria-labelledby="kb-roster-outcome">
          ${draft.marks.length || draft.bonus
            ? key('Back safe', 'kabaddi-roster-result-safe', { css: 'scoring-accent', team: state.raider })
            : key('Empty raid', 'kabaddi-roster-result-safe')}
          ${key('Tackled', 'kabaddi-roster-result-tackled', { css: 'scoring-accent', team: defending })}
          ${key('Raider out', 'kabaddi-roster-result-out', { css: 'scoring-accent', team: defending })}
        </div>
      </div>`,
    };
  }

  function confirmation(outcome, state, ctx, backLabel, backAction) {
    const { esc, key, rows, names } = ctx;
    pending = raidResult(outcome, state);
    const { allOut, revived, ignoredTouches, namedOut, points, score, label } = pending;
    const changes = names().map((name, index) => [name, points[index] ? `+${points[index]} → ${score[index]}` : String(score[index])]);
    return {
      title: allOut ? 'All out' : label,
      body: `<div class="kb-preview-sheet" data-team="${state.raider}">
        <p>${esc(awardLine(pending, ctx))}</p>
        ${namedOut.length ? `<p>${esc(namedOut.join(', '))} ${allOut ? 'out, then restored' : 'dismissed'}.${revived ? ` ${esc(revived)} returns after the raid.` : ''}</p>` : ''}
        ${ignoredTouches ? `<p>${ignoredTouches} ${ignoredTouches === 1 ? 'touch does' : 'touches do'} not score on a failed raid.</p>` : ''}
        ${rows(changes)}
        <div class="two">${key(backLabel, backAction)}${key('Confirm raid', 'kabaddi-confirm', { css: 'kb-preview-confirm' })}</div>
      </div>`,
    };
  }

  function sheet(action, state, ctx) {
    const { scene, key, names, rows } = ctx;
    if (action === 'scorecard' && committed) {
      return { title: 'Scorecard', body: rows(names().map((name, index) => [name, committed.score[index]])) };
    }
    if (scene !== 'mid' || committed) return null;

    const available = availableDefenders(state);
    if (action === 'kabaddi-counts') {
      pending = null;
      return {
        title: 'Touch count',
        body: `<div class="kb-preview-sheet" data-team="${state.raider}"><p>Touches · back safe</p>
          <div class="two kb-preview-counts" role="group" aria-label="Touch count">
            ${Array.from({ length: available - 3 }, (_, i) => i + 3).map((count) =>
            key(`+${count}`, `kabaddi-count-${count}`, { css: 'kb-preview-touch scoring-accent', title: `${count} touches` })).join('')}
          </div>
          ${key(`${available} touches · all out`, `kabaddi-count-${available}`)}
        </div>`,
      };
    }
    if (action === `kabaddi-count-${available}`) {
      draft = { ...emptyDraft(), count: available };
      return confirmation('safe', state, ctx, 'Back to counts', 'kabaddi-counts');
    }

    const outcome = action.match(/^kabaddi-roster-result-(safe|tackled|out)$/);
    if (outcome) return confirmation(outcome[1], state, ctx, 'Edit marks', 'kabaddi-edit-marks');

    if (action === 'kabaddi-roster') {
      draft = emptyDraft();
    } else if (action === 'kabaddi-bonus') {
      draft.bonus = !draft.bonus;
    } else if (action === 'kabaddi-mode-touch' || action === 'kabaddi-mode-out') {
      draft.mode = action.slice('kabaddi-mode-'.length);
    } else if (/^kabaddi-mark-[0-6]$/.test(action)) {
      const index = Number(action.slice(-1));
      const previous = draft.marks.findIndex(({ index: slot }) => slot === index);
      const mark = { index, kind: draft.mode };
      if (previous < 0) draft.marks.push(mark);
      else if (draft.marks[previous].kind === draft.mode) draft.marks.splice(previous, 1);
      else draft.marks[previous] = mark;
    } else if (action !== 'kabaddi-edit-marks') {
      return null;
    }
    pending = null;
    return rosterSheet(state, ctx);
  }

  function act(action, state, { scene }) {
    if (scene !== 'mid' || committed) return false;
    if (action === 'kabaddi-confirm' && pending) {
      committed = pending;
    } else {
      const count = /^kabaddi-(?:quick-([12])|count-([3-7]))$/.exec(action);
      const outcome = /^kabaddi-result-(safe|tackled|out)$/.exec(action);
      if (!count && !outcome) return false;
      const touches = count ? Number(count[1] || count[2]) : 0;
      if (touches >= availableDefenders(state)) return false;
      draft = { ...emptyDraft(), count: touches };
      committed = raidResult(outcome?.[1] ?? 'safe', state);
    }
    pending = null;
    return true;
  }

  return { board, sheet, reset, act, canUndo: () => Boolean(committed), undo: reset };
})();
