(() => {
  const icons = {
    vb: '<circle cx="12" cy="12" r="9"/><path d="M12 3v9l-7.8 4.5M12 12l7.8 4.5M8 4v6L3.5 13M16 4v6l4.5 3M8 20l4-2.4 4 2.4"/>',
    bd: '<path d="m6 18 3-3m-4 2 2 2a2 2 0 0 0 2.8 0l3.4-3.4-5-5-3.4 3.4a2 2 0 0 0 0 3ZM8.2 10.6 13.5 3 21 10.5l-7.6 5.3M10.7 13l6.6-6.6"/>',
    tt: '<path d="m13 15 4.8 4.8a1.8 1.8 0 0 0 2.5-2.5L15.5 13M6 14c-2.4-2.4-2.5-6.4 0-8.9s6.5-2.4 8.9 0 2.5 6.5 0 9S8.4 16.5 6 14Zm-1.2-2.6 6.8-6.8"/><circle cx="20" cy="5" r="1"/>',
    tennis: '<circle cx="12" cy="12" r="9"/><path d="M5.5 5.7c5 3.2 5 9.4 0 12.6m13-12.6c-5 3.2-5 9.4 0 12.6"/>',
    football: '<circle cx="12" cy="12" r="9"/><path d="m12 8 4 3-1.5 4.5h-5L8 11l4-3V3m4 8 4.5-1.8M8 11 3.5 9.2m6 6.3L7 19m7.5-3.5L17 19"/>',
    basketball: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M7 4.5c5 5 5 10 0 15m10-15c-5 5-5 10 0 15"/>',
    hockey: '<path d="m6 3 4 14a3 3 0 0 0 3 2h5"/><circle cx="19" cy="15" r="1"/>',
    kabaddi: '<circle cx="14.5" cy="4.5" r="1.7"/><path d="m5 9 4.5 2 3-2.5 3.5 2.4 4.5-1M12 10l-3 5 4 2.5v3M9 15l-3 4H3"/>',
    cricket: '<circle cx="12" cy="12" r="9"/><path d="M9 3.5c1 5 4 12 7 16.5M6.5 4.6c1 5 4 12 7 16.3"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    undo: '<path d="M4 10h11a5 5 0 0 1 0 10h-2M9 5l-5 5 5 5"/>',
    scorecard: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 10h16m-8 0v9"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  };
  const sportNames = {
    vb: 'Volleyball', bd: 'Badminton', tt: 'Table tennis', tennis: 'Tennis',
    football: 'Football', basketball: 'Basketball', hockey: 'Hockey', kabaddi: 'Kabaddi', cricket: 'Cricket',
  };
  const identity = {
    vb: '#fbbf24', bd: '#7c3aed', tt: '#0d9488', tennis: '#c6e83a', football: '#16a34a',
    basketball: '#f97316', hockey: '#38bdf8', kabaddi: '#e11d74', cricket: '#2563eb',
  };
  const lightIcons = ['vb', 'tennis', 'basketball', 'hockey'];
  const goalSports = ['football', 'hockey'];
  const sceneNames = {
    mid: 'Mid-match', pause: 'Break', over: 'Match complete', first: 'First serve',
    change: 'End change', deuce: 'Deuce', interval: 'Interval', decider: 'Deciding set',
  };

  const query = new URLSearchParams(location.search);
  const screen = document.querySelector('#prototype');
  const header = document.querySelector('#board-head');
  const board = document.querySelector('#board');
  const review = document.querySelector('#review');
  const reviewBody = document.querySelector('#review-body');
  const announcement = document.querySelector('#announcement');
  const sheet = document.querySelector('#sheet');
  const bare = query.get('bare') === '1';
  const longNames = query.get('names') === 'long';
  const requestedSport = query.get('sport');
  let sport = Object.hasOwn(sportNames, requestedSport) ? requestedSport : 'vb';
  let scene;
  let match;
  let ended = false;
  let sheetOpener;

  const esc = (value) => String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
  const icon = (name, css = '') => `<svg class="${css}" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
  const isSet = () => Object.hasOwn(RULES, sport);
  const fixture = () => BOARD_FIXTURES[sport].states[scene];
  const names = () => {
    if (!longNames) return isSet() ? RULES[sport].names : BOARD_FIXTURES[sport].names;
    return ['bd', 'tt', 'tennis'].includes(sport)
      ? ['Aniruddha Venkataraman Sharma', 'Radhika Lakshminarayanan Verma']
      : ['Chennai Metropolitan Sporting Association', 'Mumbai Western Suburban Sports Collective'];
  };
  const sideName = (team) => names()[team === 'A' ? 0 : 1];
  const availableScenes = () => {
    const common = ['mid', 'pause', 'over'];
    if (!isSet()) return common;
    return [...common, 'first', 'change', 'deuce', ...(sport === 'bd' ? ['interval'] : []), ...(sport === 'vb' ? ['decider'] : [])];
  };

  function selectScene(next) {
    const normalized = next === 'between' ? 'pause' : next;
    scene = availableScenes().includes(normalized) ? normalized : 'mid';
    ended = false;
    if (!isSet()) {
      match = null;
    } else if (scene === 'interval') {
      match = fill(reduce(newMatch('bd', 3), { k: 'first', who: 'A' }), 11, 8, 'A', 21);
    } else {
      match = SCRIPTS[sport][scene === 'pause' ? 'between' : scene]();
    }
  }

  function key(label, action, { css = '', disabled = false, pressed, drawing = false, graphic, title } = {}) {
    return `<button type="button" class="key ${css}${drawing ? ' sample' : ''}"${action ? ` data-action="${action}"` : ''}
      ${disabled || drawing ? ' disabled' : ''}${pressed === undefined ? '' : ` aria-pressed="${pressed}"`}
      ${title ? ` title="${esc(title)}"` : ''}>${graphic ? icon(graphic) : ''}<span>${esc(label)}</span></button>`;
  }

  function teamCard({ team, score, cue = '', status = '', meta = '', action = '', actionText = '', hint = '', points = false, goal = false, drawing = false, pressed, serving = false }) {
    const name = sideName(team);
    const tag = action || drawing ? 'button' : 'section';
    const statusId = `team-${team}-status`;
    const label = points ? `Add point for ${name}, score ${score}` : goal ? `Add goal for ${name}, score ${score}` : `${actionText} for ${name}`;
    return `<${tag} class="team" data-team="${team}"${tag === 'button' ? ` type="button" aria-label="${esc(label)}"` : ''}
      ${action ? ` data-action="${action}"` : ''}${drawing ? ' disabled' : ''}
      ${tag === 'button' && (cue || status || meta || hint) ? ` aria-describedby="${statusId}"` : ''}
      ${pressed === undefined ? '' : ` aria-pressed="${pressed}"`}>
      ${serving ? '<span class="serve-mark" aria-hidden="true"></span>' : ''}
      <span class="team-name">${esc(name)}</span>
      <span class="team-cue">${cue ? `${serving ? '' : '<i class="dot" aria-hidden="true"></i>'}${esc(cue)}` : esc(status)}</span>
      <strong class="team-score">${esc(score)}</strong>
      <span class="team-meta">${esc(meta)}</span>
      ${actionText ? `<span class="team-action">${esc(actionText)}${hint ? `<small>${esc(hint)}</small>` : ''}</span>`
        : points && tag === 'section' ? `<div class="team-action keys"><div class="three">${[1, 2, 3].map((value) =>
          `<button class="team-key" type="button" aria-label="Add ${value} for ${esc(name)}" disabled>+${value}</button>`,
        ).join('')}</div></div>` : '<span class="team-action ghost"></span>'}
      ${tag === 'button' ? `<span class="sr-only" id="${statusId}">${esc([cue || status, meta, hint].filter(Boolean).join('. '))}</span>` : ''}
    </${tag}>`;
  }

  function utility(progress) {
    return `<div class="utility" role="group" aria-label="Match tools">
      ${key('Undo', 'undo', {
        disabled: ended || !match?.ev.length, graphic: 'undo',
        title: match && undoInfo(match) ? `Undo ${undoInfo(match).sub}` : '',
      })}
      ${progress}
      ${key('More', 'more', { graphic: 'more' })}
    </div>`;
  }

  function matchProgress(title, detail) {
    return `<section class="panel set-progress" aria-label="Match progress">
      <h2>${esc(title)}</h2>${detail ? `<small>${esc(detail)}</small>` : ''}
    </section>`;
  }

  function transition(title, detail, controls) {
    return `<section class="panel transition"><h2 class="panel-title">${esc(title)}</h2>
      ${detail ? `<p>${esc(detail)}</p>` : ''}${controls}</section>`;
  }

  function setTransition(rule) {
    if (ended || !['between', 'change', 'interval'].includes(match.phase)) return '';
    if (match.phase === 'interval') {
      return transition(match.prompt.title, match.prompt.detail, key('Resume play', 'resume', { css: 'primary' }));
    }
    if (match.phase === 'change') {
      return transition(match.prompt.title, match.prompt.detail, `<div class="two">
        ${key('Swap on screen', 'change-yes')}${key('Keep screen sides', 'change-no')}
      </div>`);
    }
    const { swap, srv, fixed, why } = match.between;
    const next = `${rule.unit} ${match.g + 2}`;
    const detail = fixed ? `${sideName(srv)} serves first.` : why.replace('Tap the team that serves first', 'Choose the first server.');
    return transition(`${next} next`, detail, `<div class="two">
      ${key('Swap on screen', 'side-yes', { pressed: swap === true })}
      ${key('Keep screen sides', 'side-no', { pressed: swap === false })}
    </div>${key(`Start ${next.toLowerCase()}`, 'start', { css: 'primary', disabled: !valid(match, { k: 'start' }) })}`);
  }

  function setsBoard() {
    const rule = RULES[sport];
    const { phase, left, wins, a, b, g, bo, winner, between } = match;
    const over = phase === 'over';
    const playing = phase === 'play' && !ended;
    const first = phase === 'first' && !ended;
    const chooseServer = phase === 'between' && !between.fixed && !ended;
    const serve = playing ? rule.serve(match) : {};
    const flag = playing ? flagOf(match) : null;
    const title = ended ? 'Scoring ended' : over ? 'Match complete' : first
      ? 'Choose first server' : `${rule.unit} ${g + 1}${phase === 'between' ? ' complete' : ''}`;
    const unit = rule.unit.toLowerCase();
    const sides = [left, opp(left)];
    const cards = sides.map((team) => {
      const count = wins[team];
      return teamCard({
        team, score: over ? count : team === 'A' ? a : b, meta: over ? `${rule.unit}s won` : '',
        cue: serve.who === team ? ['Serving', serve.sub.toLowerCase()].filter(Boolean).join(' · ') : '',
        serving: serve.who === team,
        status: over && winner === team ? 'Winner' : '',
        action: playing ? `point-${team}` : first ? `first-${team}` : chooseServer ? `server-${team}` : '',
        actionText: first || chooseServer ? 'Serve first' : '',
        points: playing, hint: playing ? nextHint(match, team) : '',
        pressed: chooseServer ? between.srv === team : undefined,
      });
    }).join('');
    const won = (team) => `<span class="set-wins" data-team="${team}">
      <i class="dot" aria-hidden="true"></i><span class="sr-only">${esc(sideName(team))}: </span>
      <strong>${wins[team]}</strong> ${unit}${wins[team] === 1 ? '' : 's'} won</span>`;
    const progress = `<section class="panel set-progress" aria-label="Match progress">
      <h2>${esc(title)}</h2>
      ${over ? '' : `<div class="set-tally">${won(sides[0])}${won(sides[1])}</div>`}
      ${flag ? `<span class="flag">${esc(flag.text[0] + flag.text.slice(1).toLowerCase())}</span>` : ''}
    </section>`;
    return `<div class="team-pair" role="group" aria-label="Match score">${cards}</div>
      ${setTransition(rule)}${utility(progress)}`;
  }

  function fixtureTeams(state) {
    const pointTennis = sport === 'tennis' && scene === 'mid';
    const goal = goalSports.includes(sport) && scene === 'mid';
    const basketball = sport === 'basketball' && scene === 'mid';
    return ['A', 'B'].map((team, index) => {
      const meta = sport === 'tennis'
        ? scene === 'over' ? 'Sets won' : `${state.games[index]} games · ${state.sets[index]} ${state.sets[index] === 1 ? 'set' : 'sets'}`
        : state.onMat ? `${state.onMat[index]} on mat` : '';
      return teamCard({
        team, score: state.score[index], meta, cue: state.server === team ? 'Serving' : '',
        status: state.winner === team ? 'Winner' : '',
        serving: state.server === team,
        points: pointTennis || basketball, goal, drawing: pointTennis || goal,
      });
    }).join('');
  }

  function kabaddiPad(state) {
    return `<section class="panel raid-panel" aria-label="Raid controls">
      <header class="raid-head"><h2 class="panel-title"><i class="dot" aria-hidden="true"></i> ${esc(sideName(state.raider))} raids</h2><b>${esc(state.raid)}s</b></header>
      <div class="two">${['Touched', 'Stepped out'].map((label, index) => key(label, '', { drawing: true, pressed: index === 0 })).join('')}</div>
      <div class="four">${['1', '2', '3', '4', '5', '6', '7', 'Bonus'].map((label) => key(label, '', { drawing: true })).join('')}</div>
      <div class="three">${['Safe', 'Empty', 'Tackled'].map((label) => key(label, '', { drawing: true })).join('')}</div>
    </section>`;
  }

  const rows = (items) => `<dl class="lines">${items.map(([label, value]) =>
    `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`,
  ).join('')}</dl>`;

  function cricketBoard(state) {
    const live = scene === 'mid';
    const batting = state.batting === 'A' ? 0 : 1;
    const other = 1 - batting;
    const name = names()[batting];
    const heading = live ? `${name} batting` : name;
    const players = [['S. Iyer · Striker', '32 (24)'], ['A. Patel · Non-striker', '18 (12)'], ['R. Singh · Bowler', '2–24 (3)']];
    return `<section class="innings-hero" data-team="${state.batting}">
        <h2>${esc(heading)}</h2>
        <div class="score-line"><strong class="hero-score">${esc(state.score[batting])}</strong>
          <span class="hero-meta">${esc(state.overs[batting])} overs</span></div>
        <p class="chase">${esc(state.detail)}</p>
      </section>
      <section class="panel" aria-label="Other innings">${rows([[names()[other], `${state.score[other]}${state.overs[other] === '—' ? '' : ` · ${state.overs[other]} ov`}`]])}</section>
      ${live ? `<section class="panel" aria-label="Current players">${rows(players)}</section>
        <div class="four balls" role="group" aria-label="Delivery controls">${['0', '1', '2', '3', '4', '6', 'Wicket', 'Extras'].map((label) =>
          key(label, label === 'Extras' ? 'extras' : '', { drawing: label !== 'Extras', css: label === 'Wicket' ? 'danger' : '' }),
        ).join('')}</div>` : ''}
      ${utility(matchProgress(state.phase, 'T20'))}`;
  }

  function drawnBoard() {
    const state = fixture();
    if (sport === 'cricket') return cricketBoard(state);
    return `<div class="team-pair" role="group" aria-label="Match score">${fixtureTeams(state)}</div>
      ${sport === 'kabaddi' && scene === 'mid' ? kabaddiPad(state) : ''}
      ${scene === 'pause' ? `<p class="detail-line">${esc(state.detail)}</p>` : ''}
      ${utility(matchProgress(state.phase, state.clock ? `${state.clock} left` : ''))}`;
  }

  function paintHeader() {
    const options = Object.entries(sportNames).map(([id, label]) =>
      `<option value="${id}"${id === sport ? ' selected' : ''}>${label}</option>`,
    ).join('');
    header.innerHTML = `<label class="sport-pick${lightIcons.includes(sport) ? ' light-identity' : ''}">
      <span class="sr-only">Choose sport</span><select id="sport-picker">${options}</select>${icon(sport)}${icon('chevron', 'sport-caret')}
    </label><div class="heading"><h1 id="sport-title">${sportNames[sport]}</h1>
      <p>${isSet() ? 'Scoring board' : 'Scoring example'}</p></div>
      ${match && !ended && match.phase !== 'over' ? '<button type="button" class="text-key underlined" data-action="finish">Finish</button>' : ''}`;
  }

  function paintReview() {
    reviewBody.innerHTML = `<div class="three">${availableScenes().map((value) =>
      key(sceneNames[value], `scene-${value}`, { pressed: scene === value }),
    ).join('')}</div><p>${isSet() ? 'Choose a state to reset the local match.' :
      'These are match snapshots. The scoring controls show where actions belong.'}</p>`;
  }

  function render({ keepFocus = true } = {}) {
    const active = document.activeElement;
    const action = keepFocus && active?.dataset.action;
    const select = keepFocus && active?.id === 'sport-picker';
    screen.style.setProperty('--sport', identity[sport]);
    screen.style.setProperty('--serve-mark', SERVE_MARKS[sport] || 'none');
    board.className = `board ${sport}`;
    paintHeader();
    board.innerHTML = isSet() ? setsBoard() : drawnBoard();
    review.hidden = bare;
    if (!bare) paintReview();
    if (action) {
      const target = screen.querySelector(`[data-action="${action}"]:enabled`);
      if (target) target.focus({ preventScroll: true });
      else if (active.matches('.team, .transition button')) {
        screen.querySelector('.transition button:enabled, .team[data-action], [data-action="undo"]:enabled')?.focus({ preventScroll: true });
      }
    } else if (select) {
      screen.querySelector('#sport-picker').focus({ preventScroll: true });
    }
  }

  function scorecardRows() {
    if (!match) {
      const state = fixture();
      return names().map((name, i) => [name, state.score[i]]);
    }
    return match.games.map(([a, b], i) => [
      `${RULES[sport].unit} ${i + 1}`, match.left === 'A' ? `${a}–${b}` : `${b}–${a}`,
    ]);
  }

  function showSheet(action, opener) {
    let title;
    let body;
    if (action === 'finish') {
      title = 'Finish scoring?';
      body = `<p>End this prototype match at the current score.</p><div class="two">
        ${key('Keep scoring', 'close')}${key('Finish', 'end-local', { css: 'danger' })}
      </div>`;
    } else if (action === 'scorecard') {
      title = 'Scorecard';
      const detail = match
        ? match.games.length ? `${sideName(match.left)} · ${sideName(opp(match.left))}` : RULES[sport].ruleLine
        : fixture().detail;
      body = `<p>${esc(detail)}</p>${rows(scorecardRows())}`;
    } else if (action === 'extras') {
      title = 'Extras';
      body = `<p>Delivery controls in this scoring example.</p><div class="two">${['Wide', 'No-ball', 'Bye', 'Leg-bye'].map((label) =>
        key(label, '', { drawing: true }),
      ).join('')}</div>`;
    } else {
      title = 'Match options';
      body = `${key('Scorecard', 'scorecard', { graphic: 'scorecard' })}` + (match ? `
        ${key('Swap screen sides', 'flip', { disabled: ended || !valid(match, { k: 'flip' }) })}
        ${key('Reload starting state', 'reload')}` : sport === 'basketball' && scene !== 'over'
          ? key(scene === 'mid' ? 'Pause clock' : 'Resume clock', '', { drawing: true })
          : '');
    }
    sheetOpener = opener;
    sheet.innerHTML = `<div class="sheet-head"><h2 id="sheet-title">${title}</h2>
      <button type="button" class="text-key" data-action="close" autofocus>Done</button></div>
      <div class="sheet-body">${body}</div>`;
    if (sheet.open) sheet.querySelector('[autofocus]').focus();
    else sheet.showModal();
  }

  function announce() {
    if (!match) return;
    const scores = match.phase === 'over' ? match.wins : { A: match.a, B: match.b };
    const serving = match.phase === 'play' ? ` ${sideName(RULES[sport].serve(match).who)} serves.` : '';
    announcement.textContent = `${sideName(match.left)} ${scores[match.left]}, ${sideName(opp(match.left))} ${scores[opp(match.left)]}.${serving}`;
  }

  function changeMatch(action) {
    if (!match || ended) return;
    if (action === 'undo' && match.ev.length) {
      match = replay(match.sport, match.bo, match.ev.slice(0, -1));
    } else {
      const [verb, value] = action.split('-');
      const event = {
        point: { k: 'pt', who: value },
        first: { k: 'first', who: value },
        server: { k: 'srv', who: value },
        change: { k: 'swap', swap: value === 'yes' },
        side: { k: 'side', swap: value === 'yes' },
        resume: { k: 'resume' },
        flip: { k: 'flip' },
        start: { k: 'start' },
      }[verb];
      if (!event || !valid(match, event)) return;
      match = reduce(match, event);
    }
    render();
    announce();
  }

  for (const [key, value] of Object.entries(PALETTES.default.vars)) screen.style.setProperty(key, value);
  screen.addEventListener('change', (event) => {
    if (event.target.id !== 'sport-picker') return;
    sport = event.target.value;
    selectScene('mid');
    render();
  });
  screen.addEventListener('click', (event) => {
    const opener = event.target.closest('[data-action]');
    if (!opener) return;
    const action = opener.dataset.action;
    if (action.startsWith('scene-')) {
      selectScene(action.slice(6));
      render();
    } else if (['finish', 'scorecard', 'more', 'extras'].includes(action)) {
      showSheet(action, opener);
    } else {
      changeMatch(action);
    }
  });
  sheet.addEventListener('click', (event) => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (!action) return;
    if (action === 'scorecard') {
      showSheet(action, sheetOpener);
      return;
    }
    sheet.close();
    if (action === 'reload') {
      selectScene(scene);
      render({ keepFocus: false });
    } else if (action === 'end-local') {
      ended = true;
      render({ keepFocus: false });
      announcement.textContent = 'Scoring ended.';
    } else if (action !== 'close') {
      changeMatch(action);
    }
  });
  sheet.addEventListener('close', () => {
    const action = sheetOpener?.dataset.action;
    if (!action) return;
    const target = screen.querySelector(`[data-action="${action}"]:enabled`) || screen.querySelector('[data-action="more"]');
    target?.focus({ preventScroll: true });
  });

  selectScene(query.get('state'));
  render({ keepFocus: false });
})();
