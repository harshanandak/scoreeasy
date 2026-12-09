// @vitest-environment jsdom
// Batch D prototype gaps (#149-#152): loads the classic-script prototype modules
// against a minimal fake SE in jsdom and drives the real scorer/result screens.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));

function h(tag, attrs) {
  const el = document.createElement(tag);
  if (attrs) {
    Object.keys(attrs).forEach((k) => {
      const v = attrs[k];
      if (v == null || v === false) return;
      if (k.indexOf('on') === 0 && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'html') el.innerHTML = v;
      else el.setAttribute(k === 'class' ? 'class' : k, v === true ? '' : v);
    });
  }
  for (let i = 2; i < arguments.length; i++) appendChild(el, arguments[i]);
  return el;
}
function appendChild(el, c) {
  if (c == null || c === false) return;
  if (Array.isArray(c)) return c.forEach((x) => appendChild(el, x));
  el.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
}

function loadProto(rel) {
  const code = readFileSync(join(here, rel), 'utf8');
  (0, eval)(code);
}

function freshSE() {
  const navs = [];
  let renderImpl = null;
  let seq = 0;
  const state = { matches: {}, scheduled: [], settings: { ground: 'turf' } };
  globalThis.SE = {
    h,
    sports: {},
    screens: {},
    registerSport(def) { this.sports[def.key] = def; },
    registerScreen(name, fn) { this.screens[name] = fn; },
    sportList() { return Object.values(this.sports); },
    fmtClock(secs) {
      const m = Math.floor(secs / 60); const s = Math.floor(secs % 60);
      return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
    },
    interval() { return 0; },
    nav(x) { navs.push(x); },
    render() { if (renderImpl) renderImpl(); },
    store: {
      get: () => state,
      update(fn) { fn(state); },
    },
    newMatch(sport, teams, config) {
      seq += 1;
      const id = `m${seq}`;
      const def = this.sports[sport];
      state.matches[id] = {
        id, sport, teams, config, status: 'live', events: [],
        snapshot: def ? def.init(config) : {}, startedAt: Date.now(), endedAt: null, result: null,
      };
      return id;
    },
    doneMatches: () => Object.values(state.matches).filter((m) => m.status === 'done'),
    liveMatches: () => Object.values(state.matches).filter((m) => m.status === 'live'),
  };
  return {
    state,
    navs,
    setRender(fn) { renderImpl = fn; },
    clearRender() { renderImpl = null; },
    render() { if (renderImpl) renderImpl(); },
  };
}

function replay(def, match) {
  let snap = def.init(match.config);
  match.events.forEach((ev) => { snap = def.actions[ev.action](snap, match.config, ev.payload).snap; });
  return snap;
}

function makeApi(match, calls, harness) {
  return {
    dispatch(action, payload) {
      calls.push({ action, payload });
      const def = globalThis.SE.sports[match.sport];
      const out = def.actions[action](match.snapshot, match.config, payload);
      match.snapshot = out.snap;
      match.events.push({ action, payload: payload == null ? null : payload, label: out.label, ts: Date.now() });
      if (harness) harness.render();
    },
    undo() {
      calls.push({ action: 'undo' });
      match.events.pop();
      match.snapshot = replay(globalThis.SE.sports[match.sport], match);
      if (harness) harness.render();
    },
    end(result) { calls.push({ action: 'end', payload: result }); },
    nav(x) { globalThis.SE.nav(x); },
  };
}

function renderLoop(harness, root, def, match, api) {
  const render = () => {
    root.innerHTML = '';
    def.renderScorer(root, match, api);
  };
  harness.setRender(render);
  render();
  return render;
}

function byText(root, text) {
  // Deepest exact match: a single-child wrapper has the same text as the button
  // inside it, and clicks do not travel down to the child handler.
  const matches = [...root.querySelectorAll('*')].filter((el) => el.childNodes.length && el.textContent.trim() === text);
  return matches[matches.length - 1];
}
function byAttr(root, attr, val) {
  return root.querySelector(`[${attr}="${val}"]`);
}
async function flush() {
  await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
  await Promise.resolve();
}

afterEach(() => {
  vi.restoreAllMocks();
  delete globalThis.prompt;
  try { delete navigator.clipboard; } catch { /* noop */ }
});

describe('#149 scheduled rematch preserves teams/order/config', () => {
  function setupMatch(harness) {
    globalThis.SE.sports.cricket = {
      key: 'cricket', label: 'Cricket', icon: '🏏',
      setupFields: [
        { key: 'overs', label: 'Overs', type: 'choice', options: [{ label: '5', value: 5 }, { label: '10', value: 10 }] },
        { key: 'players', label: 'Players a side', type: 'choice', options: [{ label: '6', value: 6 }, { label: '11', value: 11 }] },
      ],
      headline: () => '0-0',
    };
    const m = {
      id: 'm1', sport: 'cricket',
      teams: [{ name: 'Reds' }, { name: 'Blues' }],
      config: { overs: 10, players: 11 },
      status: 'done', events: [], snapshot: {}, startedAt: 1000, endedAt: 2000,
      result: { summary: 'Reds won', winnerIndex: 0 },
    };
    harness.state.matches.m1 = m;
    return m;
  }

  it('Schedule stores swapped team order + cloned config', () => {
    const harness = freshSE();
    const m = setupMatch(harness);
    loadProto('flows/result.js');
    globalThis.prompt = () => 'Sun 4 PM';
    const root = document.createElement('div');
    globalThis.SE.screens.rematch(root, ['m1']);
    byText(root, '⇄ Swap').click();
    byText(root, 'Schedule').click();
    expect(harness.state.scheduled).toHaveLength(1);
    expect(harness.state.scheduled[0]).toMatchObject({
      sport: 'cricket', title: 'Blues vs Reds', when: 'Sun 4 PM',
      teams: [{ name: 'Blues' }, { name: 'Reds' }],
      config: { overs: 10, players: 11 },
    });
    harness.state.scheduled[0].config.overs = 2;
    expect(m.config.overs).toBe(10); // stored config is a copy, not the match's object
    expect(harness.navs).toContain('#/schedule');
  });

  it('Later, no time also stores teams + config', () => {
    const harness = freshSE();
    setupMatch(harness);
    loadProto('flows/result.js');
    const root = document.createElement('div');
    globalThis.SE.screens.rematch(root, ['m1']);
    byText(root, 'Later, no time').click();
    expect(harness.state.scheduled[0].teams).toEqual([{ name: 'Reds' }, { name: 'Blues' }]);
    expect(harness.state.scheduled[0].config).toEqual({ overs: 10, players: 11 });
    expect(harness.state.scheduled[0].when).toBe('');
  });

  it('setup seeded from a scheduled entry creates the match with its teams/config', () => {
    const harness = freshSE();
    loadProto('sports/cricket.js');
    loadProto('js/app.js');
    globalThis.SE.ui = {
      screen: (...kids) => h('div', null, kids),
      header: () => h('div', null, 'header'),
      microlabel: (t) => h('div', null, t),
      iconBtn: (c) => h('div', null, c),
    };
    harness.state.scheduled.push({
      sport: 'cricket', title: 'Blues vs Reds', when: 'Sun 4 PM',
      teams: [{ name: 'Blues' }, { name: 'Reds' }], config: { overs: 10, players: 11 },
    });
    const root = document.createElement('div');
    globalThis.SE.screens.setup(root, ['cricket', '0']);
    const inputs = [...root.querySelectorAll('input')].map((i) => i.value);
    expect(inputs).toEqual(['Blues', 'Reds']);
    byText(root, 'Start scoring →').click();
    const created = Object.values(harness.state.matches)[0];
    expect(created.teams).toEqual([{ name: 'Blues' }, { name: 'Reds' }]);
    expect(created.config).toEqual({ overs: 10, players: 11 }); // not defaultConfig {overs:5, players:6}
  });

  it('schedule list Start navigates to setup seeded by entry index', () => {
    const harness = freshSE();
    loadProto('flows/schedule.js');
    harness.state.scheduled.push(
      { sport: 'cricket', title: 'Legacy vs Old', when: '' },
      { sport: 'cricket', title: 'Blues vs Reds', when: 'Sun', teams: [{ name: 'Blues' }, { name: 'Reds' }], config: { overs: 10, players: 11 } },
    );
    const root = document.createElement('div');
    globalThis.SE.screens.schedule(root);
    const starts = [...root.querySelectorAll('*')].filter((el) => el.textContent.trim() === 'Start');
    starts[1].click();
    expect(harness.navs).toContain('#/setup/cricket/1');
  });
});

describe('#150 clipboard copy feedback distinguishes failure', () => {
  function renderResult(harness, writeText) {
    globalThis.SE.sports.cricket = { key: 'cricket', label: 'Cricket', icon: '🏏', headline: () => '0-0' };
    harness.state.matches.m1 = {
      id: 'm1', sport: 'cricket', teams: [{ name: 'Reds' }, { name: 'Blues' }],
      config: {}, status: 'done', events: [], snapshot: {}, startedAt: 1000, endedAt: 61000,
      result: { summary: 'Reds won by 5', winnerIndex: 0 },
    };
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    loadProto('flows/result.js');
    const root = document.createElement('div');
    globalThis.SE.screens.result(root, ['m1']);
    return root;
  }

  it('rejected writeText shows Copy failed, never Copied', async () => {
    const harness = freshSE();
    const root = renderResult(harness, vi.fn(() => Promise.reject(new Error('denied'))));
    byText(root, 'Share card ↗').click();
    await flush();
    expect(root.textContent).toContain('Copy failed ✕');
    expect(root.textContent).not.toContain('Copied ✓');
  });

  it('resolved writeText shows Copied', async () => {
    const harness = freshSE();
    const root = renderResult(harness, vi.fn(() => Promise.resolve()));
    byText(root, 'Share card ↗').click();
    await flush();
    expect(root.textContent).toContain('Copied ✓');
  });

  it('missing clipboard API shows Copy failed, not Copied', async () => {
    const harness = freshSE();
    const root = renderResult(harness, undefined);
    // renderResult defined clipboard:{writeText:undefined}; remove function to hit the guard
    byText(root, 'Share card ↗').click();
    await flush();
    expect(root.textContent).toContain('Copy failed ✕');
    expect(root.textContent).not.toContain('Copied ✓');
  });
});

describe('#150 football card side is an explicit choice', () => {
  it('each team has its own card pill dispatching that team', () => {
    const harness = freshSE();
    loadProto('sports/football.js');
    const def = globalThis.SE.sports.football;
    const match = {
      id: 'f1', sport: 'football', teams: [{ name: 'Reds' }, { name: 'Blues' }],
      config: { halfMinutes: 45, halves: 2 }, status: 'live', events: [],
      snapshot: def.init({ halfMinutes: 45, halves: 2 }),
    };
    const calls = [];
    const api = makeApi(match, calls, null);
    const root = document.createElement('div');
    def.renderScorer(root, match, api);
    const pill1 = byAttr(root, 'data-card-team', '1');
    const pill0 = byAttr(root, 'data-card-team', '0');
    expect(pill0.textContent).toContain('Reds');
    expect(pill1.textContent).toContain('Blues');
    pill1.click();
    expect(calls).toEqual([{
      action: 'card',
      payload: expect.objectContaining({ team: 1, name: 'Blues', type: 'yellow' }),
    }]);
    pill0.click();
    expect(calls[1].payload).toEqual(expect.objectContaining({ team: 0, name: 'Reds', type: 'yellow' }));
    expect(readFileSync(join(here, 'sports/football.js'), 'utf8')).not.toContain('lastActiveTeam');
  });
});

describe('#150/#152 kabaddi multi-touch and bonus+touch in one raid', () => {
  function defAndSnap() {
    const harness = freshSE();
    loadProto('sports/kabaddi.js');
    const def = globalThis.SE.sports.kabaddi;
    return { harness, def, cfg: { halfMinutes: 20 }, snap: def.init({ halfMinutes: 20 }) };
  }

  it('resolveRaid awards bonus + touch points together and flips possession', () => {
    const { def, cfg, snap } = defAndSnap();
    const res = def.actions.resolveRaid(snap, cfg, { touches: 2, bonus: true });
    expect(res.snap.points).toEqual([3, 0]);
    expect(res.snap.onMat).toEqual([7, 5]);
    expect(res.snap.raidingTeam).toBe(1);
    expect(res.label).toMatch(/bonus \+1/);
    expect(res.label).toMatch(/raid \+2/);
  });

  it('legacy raidPoint with a touch count records a multi-touch raid', () => {
    const { def, cfg, snap } = defAndSnap();
    const res = def.actions.raidPoint(snap, cfg, 3);
    expect(res.snap.points).toEqual([3, 0]);
    expect(res.snap.onMat).toEqual([7, 4]);
    expect(res.label).toMatch(/raid \+3/);
  });

  it('bonus is rejected (no point) below 6 defenders but touches still count', () => {
    const { def, cfg, snap } = defAndSnap();
    snap.onMat = [7, 5];
    const res = def.actions.resolveRaid(snap, cfg, { touches: 1, bonus: true });
    expect(res.snap.points).toEqual([1, 0]);
    expect(res.label).toMatch(/bonus unavailable/);
    expect(res.snap.onMat).toEqual([7, 4]);
  });

  it('zero-touch resolve is an empty raid; touches wiping the mat trigger all-out', () => {
    const { def, cfg, snap } = defAndSnap();
    const empty = def.actions.resolveRaid(snap, cfg, { touches: 0, bonus: false });
    expect(empty.snap.points).toEqual([0, 0]);
    expect(empty.snap.empties).toEqual([1, 0]);
    expect(empty.snap.raidingTeam).toBe(1);

    const snap2 = def.init(cfg);
    snap2.onMat = [7, 2];
    const wipe = def.actions.resolveRaid(snap2, cfg, { touches: 2, bonus: false });
    expect(wipe.snap.points).toEqual([4, 0]); // 2 touches + 2 all-out
    expect(wipe.snap.onMat[1]).toBe(7);
    expect(wipe.label).toMatch(/all out/);
  });

  it('scorer builds bonus+touches locally, then dispatches ONE resolveRaid event', () => {
    const { harness, def, cfg } = defAndSnap();
    harness.setRender(() => {});
    const match = {
      id: 'k1', sport: 'kabaddi', teams: [{ name: 'Panthers' }, { name: 'Tigers' }],
      config: cfg, status: 'live', events: [], snapshot: def.init(cfg),
    };
    const calls = [];
    const api = makeApi(match, calls, harness);
    const root = document.createElement('div');
    renderLoop(harness, root, def, match, api);

    byAttr(root, 'data-raid-bonus', '1').click();
    expect(calls).toHaveLength(0); // building only, nothing scored yet
    byAttr(root, 'data-raid-touch', '1').click(); // increment to 1 touch
    byAttr(root, 'data-raid-count', '2').click(); // count picker sets 2
    expect(calls).toHaveLength(0);
    expect(byAttr(root, 'data-resolve-raid', '1').textContent).toContain('bonus +1');
    expect(byAttr(root, 'data-resolve-raid', '1').textContent).toContain('2 touches');

    byAttr(root, 'data-resolve-raid', '1').click();
    expect(calls).toEqual([{ action: 'resolveRaid', payload: { touches: 2, bonus: true } }]);
    expect(match.snapshot.points).toEqual([3, 0]);
    expect(match.snapshot.onMat).toEqual([7, 5]);
    expect(match.snapshot.raidingTeam).toBe(1);
    expect(match.events).toHaveLength(1); // single raid event, undoable atomically
  });
});

describe('#151 cricket wicket off a wide/no-ball in the same delivery', () => {
  function defAndSnap() {
    const harness = freshSE();
    loadProto('sports/cricket.js');
    const def = globalThis.SE.sports.cricket;
    const cfg = { overs: 5, players: 6 };
    return { harness, def, cfg, snap: def.init(cfg) };
  }

  it('stumped off a wide: wicket + penalty, not a legal ball, one event', () => {
    const { def, cfg, snap } = defAndSnap();
    snap.innings[0].bat = [{ r: 5, b: 3 }, { r: 1, b: 1 }];
    const res = def.actions.wide(snap, cfg, { runs: 0, wicket: true, wicketKind: 'stumped', outBatter: 'striker' });
    const inn = res.snap.innings[0];
    expect(inn.runs).toBe(1);
    expect(inn.wickets).toBe(1);
    expect(inn.balls).toBe(0);
    expect(inn.extras.wide).toBe(1);
    expect(inn.bat[0]).toEqual({ r: 0, b: 0 });
    expect(inn.thisOver).toEqual(['wdW']);
    expect(res.label).toMatch(/Wide \+1.*WICKET stumped/);
  });

  it('run out off a no-ball: penalty + completed runs, non-striker out', () => {
    const { def, cfg, snap } = defAndSnap();
    snap.innings[0].bat = [{ r: 2, b: 1 }, { r: 3, b: 2 }];
    const res = def.actions.noball(snap, cfg, { runs: 1, wicket: true, wicketKind: 'runOut', outBatter: 'nonStriker' });
    const inn = res.snap.innings[0];
    expect(inn.runs).toBe(2); // 1 penalty + 1 completed
    expect(inn.wickets).toBe(1);
    expect(inn.balls).toBe(0);
    expect(inn.bat[1]).toEqual({ r: 0, b: 0 });
    expect(inn.bat[0].r).toBe(3);
    expect(res.label).toMatch(/No-ball \+1.*WICKET run out/);
  });

  it('extras without a wicket replay exactly as before (back-compat)', () => {
    const { def, cfg, snap } = defAndSnap();
    const res = def.actions.wide(snap, cfg, { runs: 2 });
    expect(res.snap.innings[0].wickets).toBe(0);
    expect(res.snap.innings[0].runs).toBe(3);
    expect(res.snap.innings[0].thisOver).toEqual(['3wd']);
    expect(res.label).toBe('Wide +3');
  });

  it('scorer: wide -> Stumped -> 0 runs dispatches one wide event carrying the wicket', () => {
    const { harness, def, cfg } = defAndSnap();
    const match = {
      id: 'c1', sport: 'cricket', teams: [{ name: 'Reds' }, { name: 'Blues' }],
      config: cfg, status: 'live', events: [], snapshot: def.init(cfg),
    };
    const calls = [];
    const api = makeApi(match, calls, harness);
    const root = document.createElement('div');
    renderLoop(harness, root, def, match, api);

    byAttr(root, 'data-extra', 'wide').click();
    byAttr(root, 'data-extra-wicket', 'stumped').click();
    expect(calls).toHaveLength(0); // nothing committed until runs picked
    byAttr(root, 'data-extra-runs', '0').click();
    expect(calls).toEqual([{
      action: 'wide',
      payload: { runs: 0, wicket: true, wicketKind: 'stumped', outBatter: 'striker' },
    }]);
    expect(match.snapshot.innings[0].wickets).toBe(1);
    expect(match.snapshot.innings[0].balls).toBe(0);
    expect(match.events).toHaveLength(1);
  });

  it('scorer: no-ball offers run out only (no stumped), with striker/non-striker choice', () => {
    const { harness, def, cfg } = defAndSnap();
    const match = {
      id: 'c2', sport: 'cricket', teams: [{ name: 'Reds' }, { name: 'Blues' }],
      config: cfg, status: 'live', events: [], snapshot: def.init(cfg),
    };
    const calls = [];
    const api = makeApi(match, calls, harness);
    const root = document.createElement('div');
    renderLoop(harness, root, def, match, api);

    byAttr(root, 'data-extra', 'noball').click();
    expect(byAttr(root, 'data-extra-wicket', 'stumped')).toBeNull();
    byAttr(root, 'data-extra-wicket', 'runOut').click();
    byAttr(root, 'data-extra-out', 'nonStriker').click();
    byAttr(root, 'data-extra-runs', '1').click();
    expect(calls).toEqual([{
      action: 'noball',
      payload: { runs: 1, wicket: true, wicketKind: 'runOut', outBatter: 'nonStriker' },
    }]);
    expect(match.snapshot.innings[0].wickets).toBe(1);
    expect(match.snapshot.innings[0].runs).toBe(2);
    expect(match.snapshot.innings[0].balls).toBe(0);
  });
});
