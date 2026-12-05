(() => {
  const icons = {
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
  // Icon ink on the sport badge, matching the Home sport tiles.
  const darkOnSport = ['vb', 'tennis', 'basketball', 'hockey'];
  const goalSports = ['football', 'hockey'];
  const sceneNames = {
    mid: 'Mid-match', pause: 'Break', over: 'Match complete', first: 'First serve',
    change: 'End change', deuce: 'Deuce', interval: 'Interval', decider: 'Deciding set',
  };

  const query = new URLSearchParams(location.search);
  const requestedLayout = query.get('layout');
  let pointLayout = ['row', 'stack'].includes(requestedLayout) ? requestedLayout : 'picker';
  // Tap-key look for cricket runs, Kabaddi points and basketball 1-2-3: a flat, b lifted, c one ruled strip.
  let keyStyle = ['a', 'b', 'c'].includes(query.get('keys')) ? query.get('keys') : 'b';
  // Component visual style direction: kit-craft, sport-pro, bold-court, or base (prior v2).
  let skin = ['kit-craft', 'sport-pro', 'bold-court', 'base'].includes(query.get('skin')) ? query.get('skin') : 'kit-craft';
  let theme = query.get('theme') === 'dark' ? 'dark' : 'light';
  // Without a roster, the optional "who and how" step never appears.
  let roster = query.get('roster') !== '0';
  // Kabaddi score display: one joined scoreboard with the timer in a notch below, or framed between the teams.
  let stripShape = query.get('strip') === 'frame' ? 'frame' : 'notch';
  const palette = Object.hasOwn(PALETTES, query.get('palette')) ? query.get('palette') : 'default';
  const screen = document.querySelector('#prototype');
  const header = document.querySelector('#board-head');
  const board = document.querySelector('#board');
  const review = document.querySelector('#review');
  const reviewBody = document.querySelector('#review-body');
  const reviewPicker = document.querySelector('#review-sports');
  const reviewSkinPicker = document.querySelector('#review-skins');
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
  let inlineChoice;
  let scores;
  let scoreHistory;
  const rosterExamples = { A: ['A. Kumar', 'N. Rao', 'V. Mehta'], B: ['R. Singh', 'S. Patel', 'M. Das'] };

  const esc = (value) => String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
  const icon = (name, css = '') => `<svg class="${css}" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
  const sportIcon = () => '<span class="sport-icon" aria-hidden="true"></span>';
  const isSet = () => Object.hasOwn(RULES, sport);
  const scoreOnlySport = () => goalSports.includes(sport) || sport === 'basketball';
  const isPlayable = () => isSet() || scoreOnlySport() || Boolean(activePreview());
  const fixture = () => {
    const state = BOARD_FIXTURES[sport].states[scene];
    return scores ? { ...state, score: scores } : state;
  };
  const activePreview = () => sport === 'cricket' ? cricketPreview : sport === 'kabaddi' ? kabaddiPreview : null;
  const previewContext = () => ({
    scene, esc, key, rows, sideName, names, utility, matchProgress, roster, stripShape, choice: choiceMarkup(),
    choiceContent: inlineChoice && !inlineChoice.team ? inlineChoice : null,
  });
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
    inlineChoice = null;
    activePreview()?.reset({ roster });
    scoreHistory = [];
    scores = scoreOnlySport() && scene === 'mid' ? [...BOARD_FIXTURES[sport].states.mid.score].map(Number) : null;
    if (!isSet()) {
      match = null;
    } else if (scene === 'interval') {
      match = fill(reduce(newMatch('bd', 3), { k: 'first', who: 'A' }), 11, 8, 'A', 21);
    } else {
      match = SCRIPTS[sport][scene === 'pause' ? 'between' : scene]();
    }
  }

  function key(label, action, { css = '', disabled = false, pressed, drawing = false, graphic, title, team } = {}) {
    return `<button type="button" class="key ${css}${drawing ? ' sample' : ''}"${team ? ` data-team="${team}"` : ''}${action ? ` data-action="${action}"` : ''}
      ${disabled || drawing ? ' disabled' : ''}${pressed === undefined ? '' : ` aria-pressed="${pressed}"`}
      ${title ? ` title="${esc(title)}"` : ''}>${graphic ? icon(graphic) : ''}<span>${esc(label)}</span></button>`;
  }

  function teamCard({ team, score, cue = '', status = '', meta = '', action = '', actionText = '', hint = '', points = false, goal = false, drawing = false, pressed, serving = false, accessibleAction = actionText }) {
    const name = sideName(team);
    const tag = action || drawing ? 'button' : 'section';
    const statusId = `team-${team}-status`;
    const label = points ? `Add point for ${name}, score ${score}` : goal ? `Add goal for ${name}, score ${score}` : `${accessibleAction} for ${name}, score ${score}`;
    return `<${tag} class="team" data-team="${team}"${tag === 'button' ? ` type="button" aria-label="${esc(label)}"` : ''}
      ${action ? ` data-action="${action}"` : ''}${drawing ? ' disabled' : ''}
      ${tag === 'button' && (cue || status || meta || hint) ? ` aria-describedby="${statusId}"` : ''}
      ${pressed === undefined ? '' : ` aria-pressed="${pressed}"`}>
      <span class="team-name">${esc(name)}</span>
      <span class="team-cue">${cue ? serving ? `<span class="serve-chip">${sportIcon()}${esc(cue)}</span>` : `<i class="dot" aria-hidden="true"></i>${esc(cue)}` : esc(status)}</span>
      <strong class="team-score score-figure"${String(score).length > 2 ? ' data-wide' : ''}>${esc(score)}</strong>
      <span class="team-meta">${esc(meta)}</span>
      ${actionText ? `<span class="team-action">${esc(actionText)}${hint ? `<small>${esc(hint)}</small>` : ''}</span>`
        : points && tag === 'section' ? `<div class="team-action keys"><div class="point-keys ${pointLayout}" role="group" aria-label="Points for ${esc(name)}">${[1, 2, 3].map((value) =>
          `<button class="team-key tap-key" type="button" data-action="score-${team}-${value}" aria-label="Add ${value} for ${esc(name)}"><span>${pointLayout === 'row' ? '+' : ''}${value}</span></button>`,
        ).join('')}</div></div>` : '<span class="team-action ghost"></span>'}
      ${tag === 'button' ? `<span class="sr-only" id="${statusId}">${esc([cue || status, meta, hint].filter(Boolean).join('. '))}</span>` : ''}
    </${tag}>`;
  }

  function utility(progress) {
    return `<div class="utility" role="group" aria-label="Match tools">
      ${key('Undo', 'undo', {
        disabled: ended || !(match?.ev.length || scoreHistory.length || activePreview()?.canUndo?.()), graphic: 'undo',
        title: match && undoInfo(match) ? `Undo ${undoInfo(match).sub}` : '',
      })}
      ${progress}
      ${key('More', 'more', { graphic: 'more' })}
    </div>`;
  }

  function matchProgress(title, detail) {
    return progressPanel(title, detail ? `<small>${esc(detail)}</small>` : '');
  }

  function progressPanel(title, detail) {
    return `<section class="set-progress" aria-label="Match progress">
      <h2>${esc(title)}</h2>${detail}
    </section>`;
  }

  function choiceMarkup() {
    if (!inlineChoice || inlineChoice.team) return '';
    const { title, body } = inlineChoice;
    return `<section class="panel inline-choice" data-choice-panel aria-labelledby="inline-choice-title">
      <div class="inline-choice-head"><h2 id="inline-choice-title" class="panel-title" tabindex="-1">${esc(title)}</h2>
        <button type="button" class="text-key" data-action="close-choice" aria-label="Cancel ${esc(title)}">Cancel</button></div>
      <div class="inline-choice-body">${body}</div>
    </section>`;
  }

  function teamPointPicker(team, score) {
    const name = esc(sideName(team));
    return `<section class="team team-point-picker" data-team="${team}" data-choice-panel aria-labelledby="team-point-title">
      <header class="team-point-head"><h2 id="team-point-title" tabindex="-1">${name} <strong>${esc(score)}</strong></h2>
        <button type="button" class="text-key" data-action="close-choice" aria-label="Cancel points for ${name}">×</button>
      </header>
      <div class="team-point-keys" role="group" aria-label="Points for ${name}">
        ${[1, 2, 3].map((value) => `<button type="button" class="team-key tap-key" data-action="score-${team}-${value}" aria-label="Add ${value} for ${name}">${value}</button>`).join('')}
      </div>
    </section>`;
  }

  function openChoice(content, opener) {
    const wasOpen = opener.closest('[data-choice-panel]');
    inlineChoice = { ...content, opener: wasOpen ? inlineChoice?.opener : opener.dataset.action };
    render({ keepFocus: false });
    const panel = board.querySelector('[data-choice-panel]');
    const replacement = wasOpen && panel.querySelector(`[data-action="${opener.dataset.action}"]:enabled`);
    (replacement || panel.querySelector('h2')).focus();
  }

  function closeChoice() {
    const trigger = inlineChoice?.opener;
    inlineChoice = null;
    render({ keepFocus: !trigger });
    if (trigger) {
      const target = board.querySelector(`[data-action="${trigger}"]:enabled`) || board.querySelector('[data-action="undo"]:enabled');
      target?.focus({ preventScroll: true });
    }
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
    const dot = '<i class="dot" aria-hidden="true"></i>';
    const won = (team, last) => `<span class="set-wins" data-team="${team}"><span class="sr-only">${esc(sideName(team))}: </span>${last ? '' : dot}<strong>${wins[team]}</strong>${last ? dot : ''}<span class="sr-only"> ${unit}${wins[team] === 1 ? '' : 's'} won. </span></span>`;
    const progress = progressPanel(title, `
      ${over ? '' : `<div class="set-tally">${won(sides[0], false)}<span aria-hidden="true">–</span>${won(sides[1], true)}</div>`}
      ${flag ? `<span class="flag">${esc(flag.text[0] + flag.text.slice(1).toLowerCase())}</span>` : ''}
    `);
    return `<div class="team-pair" role="group" aria-label="Match score">${cards}</div>
      ${setTransition(rule)}${utility(progress)}`;
  }

  function fixtureTeams(state) {
    const pointTennis = sport === 'tennis' && scene === 'mid';
    const goal = goalSports.includes(sport) && scene === 'mid';
    const basketball = sport === 'basketball' && scene === 'mid';
    const choose = basketball && pointLayout === 'picker';
    return ['A', 'B'].map((team, index) => {
      if (choose && inlineChoice?.team === team) return teamPointPicker(team, state.score[index]);
      const meta = sport === 'tennis'
        ? scene === 'over' ? 'Sets won' : `${state.games[index]} games · ${state.sets[index]} ${state.sets[index] === 1 ? 'set' : 'sets'}`
        : state.onMat ? `${state.onMat[index]} on mat` : '';
      return teamCard({
        team, score: state.score[index], meta, cue: state.server === team ? 'Serving' : '',
        status: state.winner === team ? 'Winner' : '',
        serving: state.server === team,
        points: pointTennis || (basketball && !choose), goal, drawing: pointTennis,
        action: goal ? `score-${team}-1` : choose ? `choose-team-${team}` : '',
        accessibleAction: choose ? 'Choose points' : undefined,
      });
    }).join('');
  }

  const rows = (items) => `<dl class="lines">${items.map(([label, value]) =>
    `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`,
  ).join('')}</dl>`;

  function drawnBoard() {
    const state = fixture();
    const preview = activePreview();
    if (preview) return preview.board(state, previewContext());
    return `<div class="team-pair" role="group" aria-label="Match score">${fixtureTeams(state)}</div>
      ${scene === 'pause' ? `<p class="detail-line">${esc(state.detail)}</p>` : ''}
      ${choiceMarkup()}
      ${utility(matchProgress(state.phase, state.clock ? `${state.clock} left` : ''))}`;
  }

  function paintHeader() {
    const title = sportNames[sport];
    const subtitle = [sport === 'cricket' ? 'T20' : '', names().join(' v '), isPlayable() ? '' : 'Example'].filter(Boolean).join(' · ');
    const canChooseSport = !bare && !reviewPicker;
    const sportPicker = canChooseSport ? `<select id="sport-picker" aria-label="Choose sport">${Object.entries(sportNames)
      .map(([id, label]) => `<option value="${id}"${id === sport ? ' selected' : ''}>${label}</option>`).join('')}</select>` : '';
    header.innerHTML = `<div class="board-header-mark" aria-hidden="true">${sportIcon()}</div>
      <div class="board-title">
      <h1 id="sport-title">${esc(title)}${canChooseSport ? icon('chevron') : ''}</h1>
      <p title="${esc(subtitle)}">${esc(subtitle)}</p>
      ${sportPicker}
      </div>
      ${match && !ended && match.phase !== 'over' ? '<button type="button" class="key board-finish" data-action="finish">Finish</button>' : ''}`;
  }

  function paintReview() {
    reviewBody.innerHTML = `<div class="three">${availableScenes().map((value) =>
      key(sceneNames[value], `scene-${value}`, { pressed: scene === value }),
    ).join('')}</div>
    ${sport === 'basketball' ? `<div class="three" role="group" aria-label="Basketball scoring layout">${key('Team then points', 'layout-picker', { pressed: pointLayout === 'picker' })}${key('Full-panel zones', 'layout-stack', { pressed: pointLayout === 'stack' })}${key('Horizontal keys', 'layout-row', { pressed: pointLayout === 'row' })}</div>` : ''}
    <div class="three" role="group" aria-label="Tap key style">${[['a', 'Keys a · flat'], ['b', 'Keys b · lifted'], ['c', 'Keys c · strip']].map(([value, label]) =>
      key(label, `keys-${value}`, { pressed: keyStyle === value })).join('')}</div>
    ${sport === 'kabaddi' ? `<div class="two" role="group" aria-label="Kabaddi timer">${key('Timer · notch', 'strip-notch', { pressed: stripShape === 'notch' })}${key('Timer · framed', 'strip-frame', { pressed: stripShape === 'frame' })}</div>` : ''}
    ${['kabaddi', 'cricket'].includes(sport) ? `<div class="two" role="group" aria-label="Team roster">${key('With roster', 'roster-on', { pressed: roster })}${key('No roster', 'roster-off', { pressed: !roster })}</div>` : ''}
    <p>${isPlayable() ? 'Choose a state to reset the scoring preview.' : 'Choose a match snapshot.'}</p>`;
  }

  function render({ keepFocus = true } = {}) {
    const active = document.activeElement;
    const action = keepFocus && active?.dataset.action;
    const select = keepFocus && active?.id === 'sport-picker';
    document.documentElement.dataset.skin = skin;
    document.documentElement.dataset.theme = theme;
    screen.dataset.skin = skin;
    screen.dataset.theme = theme;
    sheet.dataset.skin = skin;
    sheet.dataset.theme = theme;
    screen.dataset.keys = keyStyle;
    screen.style.setProperty('--sport', identity[sport]);
    screen.style.setProperty('--sport-on', darkOnSport.includes(sport) ? 'var(--ink)' : '#fff');
    screen.style.setProperty('--sport-icon', SPORT_ICONS[sport]);
    sheet.style.setProperty('--sport', identity[sport]);
    screen.style.setProperty('--serve-mark', SERVE_MARKS[sport] || 'none');
    board.className = `board ${sport}`;
    paintHeader();
    board.innerHTML = isSet() ? setsBoard() : drawnBoard();
    if (reviewPicker) {
      for (const button of reviewPicker.querySelectorAll('button')) {
        button.setAttribute('aria-pressed', String(button.dataset.action === `sport-${sport}`));
      }
    }
    if (reviewSkinPicker) {
      for (const button of reviewSkinPicker.querySelectorAll('button')) {
        const act = button.dataset.action;
        if (act?.startsWith('skin-')) button.setAttribute('aria-pressed', String(act === `skin-${skin}`));
        if (act?.startsWith('theme-')) button.setAttribute('aria-pressed', String(act === `theme-${theme}`));
      }
    }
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
    const preview = activePreview()?.sheet(action, fixture(), previewContext());
    if (preview) {
      renderSheet(preview.title, preview.body, opener);
      return;
    }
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
      const lastScore = scoreHistory.at(-1);
      const attribution = lastScore?.player ? `<p>Last score credited to ${esc(lastScore.player)}.</p>` : '';
      body = `<p>${esc(detail)}</p>${rows(scorecardRows())}${attribution}`;
    } else if (action === 'credit-score') {
      const lastScore = scoreHistory.at(-1);
      if (!lastScore) return;
      title = 'Credit last score';
      body = `<p>${esc(sideName(lastScore.team))} · Choose a player from the sample roster.</p>
        ${rosterExamples[lastScore.team].map((name, i) => key(name, `credit-player-${i}`, { pressed: lastScore.player === name })).join('')}
        ${key('Keep team score only', 'credit-player-none')}`;
    } else {
      title = 'Match options';
      body = `${key('Scorecard', 'scorecard', { graphic: 'scorecard' })}
        ${scoreHistory.length ? key('Credit last score', 'credit-score') : ''}` + (match ? `
        ${key('Swap screen sides', 'flip', { disabled: ended || !valid(match, { k: 'flip' }) })}
        ${key('Reload starting state', 'reload')}` : sport === 'basketball' && scene !== 'over'
          ? key(scene === 'mid' ? 'Pause clock' : 'Resume clock', '', { drawing: true })
          : '');
    }
    renderSheet(title, body, opener);
  }

  function renderSheet(title, body, opener) {
    sheetOpener = opener;
    const activeAction = sheet.contains(document.activeElement) ? document.activeElement.dataset.action : null;
    sheet.innerHTML = `<div class="sheet-head"><h2 id="sheet-title">${title}</h2>
      <button type="button" class="text-key" data-action="close" autofocus>Done</button></div>
      <div class="sheet-body">${body}</div>`;
    if (sheet.open) {
      const replacement = [...sheet.querySelectorAll('button:enabled[data-action]')].find((button) => button.dataset.action === activeAction);
      (replacement || sheet.querySelector('[autofocus]')).focus();
    }
    else sheet.showModal();
  }

  function announce() {
    if (activePreview()?.announcement) {
      announcement.textContent = activePreview().announcement(fixture(), previewContext());
      return;
    }
    if (scores) {
      announcement.textContent = names().map((name, index) => `${name} ${scores[index]}`).join(', ');
      return;
    }
    if (!match) return;
    const totals = match.phase === 'over' ? match.wins : { A: match.a, B: match.b };
    const serving = match.phase === 'play' ? ` ${sideName(RULES[sport].serve(match).who)} serves.` : '';
    announcement.textContent = `${sideName(match.left)} ${totals[match.left]}, ${sideName(opp(match.left))} ${totals[opp(match.left)]}.${serving}`;
  }

  function changeMatch(action) {
    if (action === 'undo' && activePreview()?.canUndo?.()) {
      activePreview().undo();
      closeChoice();
      announce();
      return;
    }
    if (scores && (action.startsWith('score-') || action === 'undo')) {
      if (action === 'undo') {
        const last = scoreHistory.pop();
        if (last) scores[last.team === 'A' ? 0 : 1] -= last.points;
      } else {
        const [, team, value] = action.split('-');
        const points = Number(value);
        scores[team === 'A' ? 0 : 1] += points;
        scoreHistory.push({ team, points });
      }
      closeChoice();
      announce();
      return;
    }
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

  function handlePreviewAction(action, opener) {
    const preview = activePreview();
    if (!preview || !action.startsWith(`${sport}-`)) return false;
    if (preview.act(action, fixture(), previewContext())) {
      closeChoice();
      announce();
    } else {
      const content = preview.sheet(action, fixture(), previewContext());
      if (content) openChoice(content, opener);
    }
    return true;
  }

  for (const [key, value] of Object.entries(PALETTES[palette].vars)) {
    screen.style.setProperty(key, value);
    sheet.style.setProperty(key, value);
  }
  // The pressed colour stays on the key for a moment after a tap, then fades.
  function flash(action) {
    requestAnimationFrame(() => {
      const target = screen.querySelector(`.tap-key[data-action="${action}"]`);
      if (!target) return;
      target.classList.add('hit');
      setTimeout(() => target.classList.remove('hit'), 360);
    });
  }

  function selectSport(next) {
    sport = next;
    selectScene('mid');
    render();
  }

  if (reviewPicker) {
    reviewPicker.innerHTML = Object.entries(sportNames).map(([id, label]) => key(label, `sport-${id}`)).join('');
  }
  if (reviewSkinPicker) {
    reviewSkinPicker.innerHTML = `<div class="skin-row">${[
      ['kit-craft', 'A · Kit Craft'],
      ['sport-pro', 'B · Sport Pro'],
      ['bold-court', 'C · Bold Court'],
      ['base', 'Prior v2'],
    ].map(([id, label]) => key(label, `skin-${id}`)).join('')}</div>
    <div class="two">${key('Light', 'theme-light')}${key('Dark', 'theme-dark')}</div>`;
  }
  screen.addEventListener('change', (event) => {
    if (event.target.id === 'sport-picker') selectSport(event.target.value);
  });
  screen.addEventListener('click', (event) => {
    const opener = event.target.closest('[data-action]');
    if (!opener) return;
    const action = opener.dataset.action;
    if (opener.classList.contains('tap-key')) flash(action);
    if (handlePreviewAction(action, opener)) return;
    if (inlineChoice && (action === 'close-choice' || action === 'close')) {
      closeChoice();
    } else if (action.startsWith('choose-team-')) {
      openChoice({ team: action.at(-1) }, opener);
    } else if (action.startsWith('sport-')) {
      selectSport(action.slice(6));
    } else if (action.startsWith('skin-')) {
      skin = action.slice(5);
      render();
    } else if (action.startsWith('theme-')) {
      theme = action.slice(6);
      render();
    } else if (action.startsWith('keys-')) {
      keyStyle = action.slice(5);
      render();
    } else if (action === 'strip-notch' || action === 'strip-frame') {
      stripShape = action.slice(6);
      render();
    } else if (action === 'roster-on' || action === 'roster-off') {
      roster = action === 'roster-on';
      selectScene(scene);
      render();
    } else if (action.startsWith('layout-')) {
      inlineChoice = null;
      pointLayout = action.slice(7);
      render();
    } else if (action.startsWith('scene-')) {
      selectScene(action.slice(6));
      render();
    } else if (['finish', 'scorecard', 'more'].includes(action)) {
      showSheet(action, opener);
    } else {
      changeMatch(action);
    }
  });
  screen.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !inlineChoice || sheet.open) return;
    event.preventDefault();
    closeChoice();
  });
  sheet.addEventListener('click', (event) => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (!action) return;
    if (action === 'scorecard' || action === 'credit-score') {
      showSheet(action, sheetOpener);
      return;
    }
    if (action.startsWith('credit-player-')) {
      const last = scoreHistory.at(-1);
      if (last) last.player = rosterExamples[last.team][action.slice('credit-player-'.length)];
      sheet.close();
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
