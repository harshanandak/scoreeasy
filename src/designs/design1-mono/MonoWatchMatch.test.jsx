import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import MonoWatchMatch, { finalShareModel } from './MonoWatchMatch';
import { api } from '../../../convex/_generated/api';
import { createKabaddiMatch } from '../../utils/kabaddiQuickMatch';
import { resolveKabaddiRules } from '../../utils/kabaddiRules';
import { beginLiveRaid, landRaid, markDefender } from '../../utils/kabaddiBoardModel';
import { kabaddiSnapshot } from '../../utils/kabaddiBroadcast';

// Mock the Convex client hooks so useQuery / usePaginatedQuery return fixtures.
// The component switches on the function reference, so the api mock below hands
// out distinct string refs per query.
const mocks = vi.hoisted(() => ({
  snapshot: undefined,
  meta: undefined,
  paginated: { results: [], status: 'Exhausted', loadMore: vi.fn(), isLoading: false },
  // Convex connectionState() shape. Default = healthy connected socket.
  connection: { isWebSocketConnected: true, hasEverConnected: true, connectionRetries: 0 },
}));

vi.mock('convex/react', () => ({
  useQuery: (ref) => {
    if (ref === 'live:getByToken') return mocks.snapshot;
    if (ref === 'live:getMeta') return mocks.meta;
    return undefined;
  },
  usePaginatedQuery: () => mocks.paginated,
  useConvexConnectionState: () => mocks.connection,
  useMutation: () => vi.fn().mockResolvedValue({ ok: true }), // ReportMatch report
}));

vi.mock('../../../convex/_generated/api', () => ({
  api: {
    live: {
      getByToken: 'live:getByToken',
      getMeta: 'live:getMeta',
      listEvents: 'live:listEvents',
      report: 'live:report',
    },
  },
}));

// A volleyball snapshot — A leads 18-21 in set 2, A serving, still live.
const VOLLEY_SNAPSHOT = {
  sport: 'volleyball',
  status: 'live',
  scorecardKind: 'volleyball',
  pointsA: 18,
  pointsB: 21,
  setsA: 1,
  setsB: 0,
  setScores: [{ a: 25, b: 20 }],
  servingTeam: 'A',
  currentUnit: 2,
  periodLabel: 'SET 2',
  lastSeq: 4,
  startedAt: 1000,
  lastEventAt: 1000,
  isYouthMatch: false,
};

const META = {
  sport: 'volleyball',
  teamA: { name: 'Reds' },
  teamB: { name: 'Blues' },
  players: [],
  isYouthMatch: false,
};

// Public event rows in DESCENDING seq order — listEvents is now .order("desc")
// so the first page is the newest plays (the live tail). FeedPanel renders them
// as-returned (no client reversal).
const EVENTS = [
  { seq: 3, type: 'point', team: 'B', value: 1, runningA: 1, runningB: 2, setsA: 0, setsB: 0, at: 3000 },
  { seq: 2, type: 'point', team: 'B', value: 1, runningA: 1, runningB: 1, setsA: 0, setsB: 0, at: 2000 },
  { seq: 1, type: 'point', team: 'A', value: 1, runningA: 1, runningB: 0, setsA: 0, setsB: 0, at: 1000 },
];

// A goals snapshot — A leads 3-2. setScores empty (flat-points sport).
const GOALS_SNAPSHOT = {
  sport: 'football',
  status: 'live',
  scorecardKind: 'goals',
  pointsA: 3,
  pointsB: 2,
  setsA: 0,
  setsB: 0,
  setScores: [],
  servingTeam: null,
  currentUnit: 1,
  periodLabel: undefined,
  lastSeq: 5,
  startedAt: 1000,
  lastEventAt: 1000,
  isYouthMatch: false,
};

// A cricket snapshot — 1st innings, India 150/3, opponent not yet batted (0).
const CRICKET_SNAPSHOT = {
  sport: 'cricket',
  status: 'live',
  scorecardKind: 'cricket',
  pointsA: 150,
  pointsB: 0,
  setsA: 0,
  setsB: 0,
  setScores: [],
  servingTeam: null,
  currentUnit: 1,
  periodLabel: 'India 150/3 (25.2 ov)',
  lastSeq: 30,
  startedAt: 1000,
  lastEventAt: 1000,
  isYouthMatch: false,
};

function CurrentSearch() {
  return <span hidden data-testid="current-search">{useLocation().search}</span>;
}

function renderAt(token = 'ABC123', search = '') {
  return render(
    <MemoryRouter initialEntries={[`/live/${token}${search}`]}>
      <CurrentSearch />
      <Routes>
        <Route path="/live/:token" element={<MonoWatchMatch />} />
      </Routes>
    </MemoryRouter>,
  );
}

function selectOption(label) {
  fireEvent.click(screen.getByRole('button', { name: 'Match options' }));
  const sheet = screen.getByRole('dialog', { name: 'Match options' });
  fireEvent.click(within(sheet).getByRole('button', { name: label }));
}

describe('TV / Projector', () => {
  it.each([
    [VOLLEY_SNAPSHOT, 'SET 2'],
    [{ ...VOLLEY_SNAPSHOT, sport: 'badminton', periodLabel: 'Game 2' }, 'Game 2'],
    [{ ...VOLLEY_SNAPSHOT, sport: 'tabletennis', periodLabel: 'Game 2' }, 'Game 2'],
    [{ ...VOLLEY_SNAPSHOT, sport: 'tennis', scorecardKind: 'tennis', periodLabel: '40-AD' }, '40-AD'],
    [{ ...GOALS_SNAPSHOT, periodLabel: 'Second half' }, 'Second half'],
    [{ ...GOALS_SNAPSHOT, sport: 'hockey', periodLabel: 'Q2' }, 'Q2'],
    [{ ...GOALS_SNAPSHOT, sport: 'basketball', periodLabel: 'Q3',
      periodClock: { phase: 'playing', startedAt: 1000, elapsed: 35, duration: 600 } }, '9:25'],
    [{ ...CRICKET_SNAPSHOT, currentUnit: 2, pointsB: 92, periodLabel: 'Blues 92/4 (14.2 ov) · Target 151' }, 'Target 151'],
  ])('opens the published $sport scoreboard directly', (snapshot, detail) => {
    mocks.snapshot = snapshot;
    mocks.meta = META;
    renderAt('ABC123', '?hall=west&tv=1');
    const board = within(screen.getByRole('main', { name: 'TV scoreboard' }));
    if (snapshot.sport === 'cricket') {
      const facts = within(board.getByRole('region', { name: 'Innings facts' }));
      const hero = within(board.getByRole('region', { name: 'Batting innings' }));
      expect(facts.getByText(String(snapshot.pointsA))).toBeInTheDocument();
      expect(hero.getByText(String(snapshot.pointsB))).toBeInTheDocument();
    } else {
      for (const side of ['A', 'B']) {
        const serving = snapshot.servingTeam === side && snapshot.status !== 'final';
        const name = `${META[`team${side}`].name}${serving ? ', serving' : ''}`;
        const team = within(board.getByRole('region', { name }));
        expect(team.getByText(String(snapshot[`points${side}`]))).toBeInTheDocument();
      }
    }
    expect(board.getByText(detail, { exact: false })).toBeInTheDocument();
    expect(board.queryByRole('link', { name: 'Scan to follow live' })).toBeNull();
    expect(board.getByRole('button', { name: 'Match options' })).toHaveAttribute('aria-haspopup', 'dialog');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByTestId('current-search').textContent).toBe('?hall=west');
    expect(screen.getByRole('button', { name: 'Match options' })).toHaveFocus();
  });

  it.each([
    [{ isWebSocketConnected: false, hasEverConnected: true, connectionRetries: 2 }, 'Reconnecting'],
    [{ isWebSocketConnected: false, hasEverConnected: true, connectionRetries: 8 }, 'Offline'],
  ])('shows a visible neutral %s pill on TV instead of claiming live', (connection, word) => {
    mocks.snapshot = VOLLEY_SNAPSHOT;
    mocks.meta = META;
    mocks.connection = connection;
    renderAt('ABC123', '?tv=1');
    const board = within(screen.getByRole('main', { name: 'TV scoreboard' }));
    expect(board.getByText(word)).toBeInTheDocument();
    expect(board.queryByText('Live')).toBeNull();
  });

  it('shows the abandoned outcome in the neutral TV pill and header subline', () => {
    mocks.snapshot = { ...VOLLEY_SNAPSHOT, status: 'final', resultType: 'abandoned' };
    mocks.meta = META;
    renderAt('ABC123', '?tv=1');
    const board = within(screen.getByRole('main', { name: 'TV scoreboard' }));
    expect(board.getByText('Abandoned')).toBeInTheDocument();
    expect(board.getByText('No result')).toBeInTheDocument();
    expect(board.queryByText('Final')).toBeNull();
  });

  it('uses Games for badminton and table tennis, while tennis keeps its point-state footer', () => {
    for (const sport of ['badminton', 'tabletennis']) {
      mocks.snapshot = { ...VOLLEY_SNAPSHOT, sport, periodLabel: 'Game 2' };
      mocks.meta = META;
      const view = renderAt('ABC123', '?tv=1');
      const board = within(screen.getByRole('main', { name: 'TV scoreboard' }));
      expect(board.getByText('Game 2 · Games 1–0')).toBeInTheDocument();
      view.unmount();
    }
    mocks.snapshot = { ...VOLLEY_SNAPSHOT, sport: 'tennis', scorecardKind: 'tennis', periodLabel: '40-AD' };
    mocks.meta = META;
    renderAt('ABC123', '?tv=1');
    const board = within(screen.getByRole('main', { name: 'TV scoreboard' }));
    expect(board.getByText('Set 2 · 40-AD')).toBeInTheDocument();
    expect(board.queryByText(/Sets 1–0/)).toBeNull();
  });

  it('shows kabaddi raid and mat state, releases the screen lock when exiting', async () => {
    let raid = beginLiveRaid(createKabaddiMatch({ names: ['Reds', 'Blues'], format: { kabaddiRules: resolveKabaddiRules('standard') } }), { atMs: 1000 });
    raid = markDefender(raid, 'B1', 'touched');
    raid = markDefender(raid, 'B2', 'touched');
    raid = landRaid(raid, 'safe', { atMs: 2000 });
    raid = beginLiveRaid(raid, { atMs: 3000 });
    raid = markDefender(raid, 'A1', 'touched');
    raid = markDefender(raid, 'A2', 'touched');
    raid = landRaid(raid, 'safe', { atMs: 4000 });
    raid = beginLiveRaid(raid, { atMs: 5000 });
    mocks.snapshot = { ...GOALS_SNAPSHOT, sport: 'kabaddi', scorecardKind: 'kabaddi', pointsA: 2, pointsB: 2, kabaddi: kabaddiSnapshot(raid) };
    mocks.meta = META;
    const release = vi.fn().mockResolvedValue(undefined);
    const request = vi.fn().mockResolvedValue({ release });
    vi.spyOn(window, 'navigator', 'get').mockReturnValue(Object.assign(Object.create(navigator), { wakeLock: { request } }));
    renderAt();
    fireEvent.click(screen.getByRole('button', { name: 'Match options' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'TV / Projector view' })));
    expect(request).toHaveBeenCalledWith('screen');
    expect(screen.getByText(/Raid 3/)).toBeInTheDocument();
    // Blues' two touch points revive the two Blues put out by the first raid.
    expect(screen.getByRole('region', { name: 'Reds, 5 of 7 on the mat' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Blues, 7 of 7 on the mat' })).toBeInTheDocument();
    selectOption('Exit TV view');
    expect(release).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Match options' })).toHaveFocus();
  });

  it('releases a pending wake lock if sharing stops and the viewer leaves TV mode', async () => {
    mocks.snapshot = null;
    let resolveLock;
    const request = vi.fn(() => new Promise(resolve => { resolveLock = resolve; }));
    const release = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(window, 'navigator', 'get').mockReturnValue(Object.assign(Object.create(navigator), { wakeLock: { request } }));
    renderAt('ABC123', '?tv=1');
    expect(screen.getByRole('heading', { name: 'This match is not being shared' })).toBeInTheDocument();
    expect(screen.queryByRole('main', { name: 'TV scoreboard' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Exit TV view' }));
    await act(async () => resolveLock({ release }));
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('keeps the same timed raid and mat counts when moving from phone to projector', () => {
    const match = createKabaddiMatch({ names: ['Reds', 'Blues'], format: { kabaddiRules: resolveKabaddiRules('standard') } });
    const raid = beginLiveRaid(match, { atMs: 1000 });
    mocks.snapshot = { ...GOALS_SNAPSHOT, sport: 'kabaddi', scorecardKind: 'kabaddi', pointsA: 0, pointsB: 0, kabaddi: kabaddiSnapshot(raid) };
    mocks.meta = META;
    Date.now.mockReturnValue(6000);
    renderAt();
    expect(screen.getByLabelText('Raid clock: 25 seconds')).toHaveTextContent('25');
    selectOption('TV / Projector view');
    const tv = within(screen.getByRole('main', { name: 'TV scoreboard' }));
    expect(tv.getByLabelText('Raid clock: 25 seconds')).toHaveTextContent('25');
    expect(tv.getAllByRole('region', { name: /7 of 7 on the mat/ })).toHaveLength(2);
  });
});

beforeEach(() => {
  mocks.snapshot = undefined;
  mocks.meta = undefined;
  mocks.paginated = { results: [], status: 'Exhausted', loadMore: vi.fn(), isLoading: false };
  mocks.connection = { isWebSocketConnected: true, hasEverConnected: true, connectionRetries: 0 };
  vi.spyOn(Date, 'now').mockReturnValue(1000);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('unsupported kabaddi data', () => {
  it.each([
    ['unknown snapshot version', k => { k.version = 99; }],
    ['malformed last-raid pair', k => { k.lastRaid.lostSlots = [[]]; }],
    ['invalid last-raid team index', k => { k.lastRaid.team = 3; }],
    ['malformed score categories', k => { k.scores = [null, null]; }],
  ])('shows the unsupported screen without crashing on %s', (_label, corrupt) => {
    const initial = createKabaddiMatch({ names: ['Royals', 'Strikers'] });
    const landed = landRaid(markDefender(beginLiveRaid(initial, { atMs: 100 }), 'B1', 'touched'), 'safe', { atMs: 200 });
    const k = kabaddiSnapshot(landed);
    corrupt(k);
    mocks.snapshot = { ...GOALS_SNAPSHOT, sport: 'kabaddi', scorecardKind: 'kabaddi', pointsA: 1, pointsB: 0, kabaddi: k };
    mocks.meta = { ...META, sport: 'kabaddi' };
    renderAt();
    expect(screen.getByRole('heading', { name: "This match can't be displayed" })).toBeInTheDocument();
  });
});

describe('MonoWatchMatch', () => {
  it.each(['football', 'kabaddi', 'basketball', 'hockey', 'cricket'])('never invents sets or a numbered period for an unlabelled %s snapshot', (sport) => {
    mocks.snapshot = { ...GOALS_SNAPSHOT, sport, scorecardKind: sport === 'cricket' ? 'cricket' : 'goals' };
    mocks.meta = { ...META, sport };
    const { container } = renderAt();
    expect(container.textContent).not.toMatch(/sets/i);
    fireEvent.click(screen.getByRole('tab', { name: 'Stats' }));
    expect(container.textContent).not.toMatch(/sets/i);
    const period = within(screen.getByRole('region', { name: 'Match stats' })).getByText(sport === 'cricket' ? 'Period' : 'Match format').parentElement;
    expect(period).toHaveTextContent('—');
    expect(period).not.toHaveTextContent('#1');
  });

  it.each(['First to 21', '40 min match'])('shows the goals match format %s in the scorebug and stats without sets', (periodLabel) => {
    mocks.snapshot = { ...GOALS_SNAPSHOT, periodLabel };
    mocks.meta = { ...META, sport: 'football' };
    const { container } = renderAt();
    const bug = screen.getByRole('banner', { name: 'Match scorebug' });
    expect(within(bug).getByText(periodLabel)).toBeInTheDocument();
    expect(bug.querySelector('[aria-live]')).toHaveTextContent(periodLabel);
    fireEvent.click(screen.getByRole('tab', { name: 'Stats' }));
    const stats = screen.getByRole('region', { name: 'Match stats' });
    expect(within(stats).getByText('Match format').parentElement).toHaveTextContent(periodLabel);
    expect(within(stats).queryByText('Period')).not.toBeInTheDocument();
    expect(container.textContent).not.toMatch(/sets/i);
  });

  it('keeps the sets fallback and numbered period for a sets sport', () => {
    mocks.snapshot = { ...VOLLEY_SNAPSHOT, periodLabel: undefined };
    mocks.meta = META;
    renderAt();
    expect(within(screen.getByRole('banner', { name: 'Match scorebug' })).getByText('1–0 sets')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Stats' }));
    const stats = screen.getByRole('region', { name: 'Match stats' });
    expect(within(stats).getByText('Sets')).toBeInTheDocument();
    expect(within(stats).getByText('Period')).toBeInTheDocument();
    expect(within(stats).queryByText('Match format')).not.toBeInTheDocument();
    expect(within(stats).getByText('#2')).toBeInTheDocument();
  });

  it.each(['pickleball', 'squash', 'rugby', 'futsal', 'handball'])('a shared %s match this client cannot render says it cannot be displayed, never that it is not shared', (sport) => {
    mocks.snapshot = { ...GOALS_SNAPSHOT, sport };
    mocks.meta = { ...META, sport };
    renderAt();
    expect(screen.getByRole('heading', { name: "This match can't be displayed" })).toBeInTheDocument();
    expect(screen.queryByText('This match is not being shared')).not.toBeInTheDocument();
    expect(screen.queryByRole('banner', { name: 'Match scorebug' })).not.toBeInTheDocument();
  });

  it('renders the pinned scorebug from a volleyball snapshot + names', () => {
    mocks.snapshot = VOLLEY_SNAPSHOT;
    mocks.meta = META;
    renderAt();

    const bug = screen.getByRole('banner', { name: 'Match scorebug' });
    expect(within(bug).getByText('Reds')).toBeInTheDocument();
    expect(within(bug).getByText('Blues')).toBeInTheDocument();
    expect(within(bug).getByText('18')).toBeInTheDocument();
    expect(within(bug).getByText('21')).toBeInTheDocument();
    // Live eyebrow present; not paused/final.
    expect(within(bug).getByText('Live')).toBeInTheDocument();
    expect(within(bug).queryByText('Paused')).not.toBeInTheDocument();
    expect(within(bug).queryByText('Final')).not.toBeInTheDocument();
  });

  it('renders the feed from the paginated events (newest first, score-after)', () => {
    mocks.snapshot = VOLLEY_SNAPSHOT;
    mocks.meta = META;
    mocks.paginated = { results: EVENTS, status: 'Exhausted', loadMore: vi.fn(), isLoading: false };
    renderAt();

    const feed = screen.getByRole('region', { name: 'Commentary feed' });
    const items = within(feed).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    // Newest event (seq 3) is first; its score-after is 1-2.
    expect(within(items[0]).getByText('1–2')).toBeInTheDocument();
    // Team names appear in the descriptions.
    expect(within(feed).getAllByText(/Reds|Blues/).length).toBeGreaterThan(0);
  });

  it('labels serve switches and corrections instead of rendering "+0" / "+-1"', () => {
    mocks.snapshot = VOLLEY_SNAPSHOT;
    mocks.meta = META;
    mocks.paginated = {
      results: [
        // A correction (value -1) and a serve switch (value 0) must NOT render as
        // "+-1" / "+0" — they are the exact rows issue spectators saw broken.
        { seq: 3, type: 'correction', team: 'A', value: -1, runningA: 0, runningB: 1, setsA: 0, setsB: 0, at: 3000 },
        { seq: 2, type: 'serve_change', team: 'B', value: 0, runningA: 1, runningB: 1, setsA: 0, setsB: 0, servingAfter: 'B', at: 2000 },
        { seq: 1, type: 'point', team: 'A', value: 1, runningA: 1, runningB: 1, setsA: 0, setsB: 0, at: 1000 },
      ],
      status: 'Exhausted',
      loadMore: vi.fn(),
      isLoading: false,
    };
    renderAt();

    const feed = screen.getByRole('region', { name: 'Commentary feed' });
    // Serve switch is labelled "Serve → <new server>"; correction names the team.
    expect(within(feed).getByText(/Serve/)).toBeInTheDocument();
    expect(within(feed).getByText(/Correction/)).toBeInTheDocument();
    // The broken labels never appear (the point row is "+1", not "+0").
    expect(within(feed).queryByText(/\+0/)).not.toBeInTheDocument();
    expect(within(feed).queryByText(/\+-1/)).not.toBeInTheDocument();
  });

  it('scorecard (goals) renders the total from the snapshot, no winner mid-match', () => {
    // Snapshot says 3-2 LIVE; the loaded event page is EMPTY. A correct scorecard
    // shows the snapshot totals (re-deriving from the partial page would show 0-0)
    // and must NOT declare a winner while the match is in progress.
    mocks.snapshot = GOALS_SNAPSHOT; // status 'live'
    mocks.meta = { ...META, sport: 'football' };
    mocks.paginated = { results: [], status: 'Exhausted', loadMore: vi.fn(), isLoading: false };
    const { container } = renderAt('ABC123', '?kiosk=1'); // kiosk renders the scorecard directly
    expect(container.textContent).not.toMatch(/sets/i);

    const card = screen.getByRole('region', { name: 'Line score' });
    expect(within(card).getByText('3')).toBeInTheDocument();
    expect(within(card).getByText('2')).toBeInTheDocument();
    // LIVE → no winner highlight, total column labelled "Total" not "Final".
    expect(card.querySelector('[data-winner]')).toBeNull();
    expect(within(card).getByText('Total')).toBeInTheDocument();
    expect(within(card).queryByText('Final')).not.toBeInTheDocument();
  });

  it('an abandoned final snapshot keeps the score without a winner highlight', () => {
    mocks.snapshot = { ...GOALS_SNAPSHOT, status: 'final', resultType: 'abandoned' };
    mocks.meta = { ...META, sport: 'football' };
    renderAt('ABC123', '?kiosk=1');
    const bug = screen.getByRole('banner', { name: 'Match scorebug' });
    expect(within(bug).getByText('Abandoned')).toBeInTheDocument();
    expect(within(bug).getByText(/No result/)).toBeInTheDocument();
    const card = screen.getByRole('region', { name: 'Line score' });
    expect(within(card).getByText('3')).toBeInTheDocument();
    expect(within(card).getByText('2')).toBeInTheDocument();
    expect(card.querySelector('[data-winner]')).toBeNull();
    expect(screen.queryByText('▸ Reds')).not.toBeInTheDocument();
  });

  it('scorecard (goals) DOES highlight the winner once the match is final', () => {
    mocks.snapshot = { ...GOALS_SNAPSHOT, status: 'final' };
    mocks.meta = { ...META, sport: 'football' };
    mocks.paginated = { results: [], status: 'Exhausted', loadMore: vi.fn(), isLoading: false };
    renderAt('ABC123', '?kiosk=1');

    const card = screen.getByRole('region', { name: 'Line score' });
    expect(card.querySelector('[data-winner]')).not.toBeNull(); // A (3) wins
    expect(within(card).getByText('Final')).toBeInTheDocument();
  });

  it('scorecard (cricket) shows per-side runs + period line, never a misleading "leads by"', () => {
    // Innings 1: 150-0. "India leads by 150" / a "150–0 margin" would be wrong.
    mocks.snapshot = CRICKET_SNAPSHOT;
    mocks.meta = { ...META, sport: 'cricket' };
    mocks.paginated = { results: [], status: 'Exhausted', loadMore: vi.fn(), isLoading: false };
    renderAt('ABC123', '?kiosk=1');

    const card = screen.getByRole('region', { name: 'Match summary' });
    expect(within(card).getByText('150')).toBeInTheDocument();
    expect(within(card).getByText('India 150/3 (25.2 ov)')).toBeInTheDocument(); // authoritative line
    expect(within(card).queryByText(/leads by/i)).not.toBeInTheDocument();
  });

  it('uses stable keys even when both teams share the same name (no dup-key warning)', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.snapshot = CRICKET_SNAPSHOT;
    mocks.meta = { ...META, sport: 'cricket', teamA: { name: 'White' }, teamB: { name: 'White' } };
    mocks.paginated = { results: [], status: 'Exhausted', loadMore: vi.fn(), isLoading: false };
    renderAt('ABC123', '?kiosk=1'); // SnapshotSummary renders two same-named rows

    const dupKey = errSpy.mock.calls.some((c) => /same key/i.test(String(c[0])));
    expect(dupKey).toBe(false);
  });

  it('stats tab is driven by the snapshot (points/sets/serving), not the event page', () => {
    mocks.snapshot = VOLLEY_SNAPSHOT; // 18-21, 1-0 sets, A serving, SET 2
    mocks.meta = META;
    mocks.paginated = { results: [], status: 'Exhausted', loadMore: vi.fn(), isLoading: false };
    renderAt();

    fireEvent.click(screen.getByRole('tab', { name: 'Stats' }));
    const stats = screen.getByRole('region', { name: 'Match stats' });
    expect(within(stats).getByText('18')).toBeInTheDocument();
    expect(within(stats).getByText('21')).toBeInTheDocument();
    expect(within(stats).getByText('1–0')).toBeInTheDocument();
    expect(within(stats).getByText('Reds')).toBeInTheDocument(); // serving team
  });

  it('says the match is not being shared when getByToken returns null, with a way home', () => {
    mocks.snapshot = null; // resolved not-found / private / stopped: the server never says which
    mocks.meta = null;
    renderAt();

    expect(screen.getByRole('heading', { name: 'This match is not being shared' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Score Easy' })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('banner', { name: 'Match scorebug' })).not.toBeInTheDocument();
  });

  describe('a snapshot that never arrives', () => {
    beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
    afterEach(() => vi.useRealTimers());

    const waitOut = () => act(() => { vi.advanceTimersByTime(12000); });

    it('keeps the skeleton while the snapshot is still within the wait', () => {
      mocks.snapshot = undefined;
      renderAt();
      act(() => { vi.advanceTimersByTime(5000); });
      expect(screen.getByLabelText('Loading match')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    });

    it('replaces the skeleton with a retry and a way home after the wait', () => {
      mocks.snapshot = undefined;
      renderAt();
      waitOut();

      expect(screen.queryByLabelText('Loading match')).not.toBeInTheDocument();
      expect(screen.getByRole('heading', { name: "Can't load this match" })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Go to Score Easy' })).toHaveAttribute('href', '/');
    });

    it('Try again goes back to loading, then shows the match when the snapshot arrives', () => {
      mocks.snapshot = undefined;
      const view = renderAt();
      waitOut();

      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(screen.getByLabelText('Loading match')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: "Can't load this match" })).not.toBeInTheDocument();

      mocks.snapshot = VOLLEY_SNAPSHOT;
      mocks.meta = META;
      view.rerender(
        <MemoryRouter initialEntries={['/live/ABC123']}>
          <Routes>
            <Route path="/live/:token" element={<MonoWatchMatch />} />
          </Routes>
        </MemoryRouter>,
      );
      expect(screen.getByRole('banner', { name: 'Match scorebug' })).toBeInTheDocument();
    });

    it('shows the match, not the error, when the snapshot lands after the wait', () => {
      mocks.snapshot = undefined;
      const view = renderAt();
      waitOut();
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();

      mocks.snapshot = VOLLEY_SNAPSHOT;
      mocks.meta = META;
      view.rerender(
        <MemoryRouter initialEntries={['/live/ABC123']}>
          <Routes>
            <Route path="/live/:token" element={<MonoWatchMatch />} />
          </Routes>
        </MemoryRouter>,
      );
      expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
      expect(screen.getByRole('banner', { name: 'Match scorebug' })).toBeInTheDocument();
    });
  });

  it('shows the PAUSED badge when the last event is stale (> 90s)', () => {
    Date.now.mockReturnValue(VOLLEY_SNAPSHOT.lastEventAt + 91000);
    mocks.snapshot = VOLLEY_SNAPSHOT;
    mocks.meta = META;
    renderAt();

    const bug = screen.getByRole('banner', { name: 'Match scorebug' });
    expect(within(bug).getByText('Paused')).toBeInTheDocument();
  });

  it('shows the abandoned outcome in the neutral phone pill and header subline', () => {
    mocks.snapshot = { ...VOLLEY_SNAPSHOT, status: 'final', resultType: 'abandoned' };
    mocks.meta = META;
    renderAt();
    const bug = screen.getByRole('banner', { name: 'Match scorebug' });
    expect(within(bug).getByText('Abandoned')).toBeInTheDocument();
    expect(within(bug).getByText(/No result/)).toBeInTheDocument();
    expect(within(bug).queryByText('Final')).toBeNull();
  });

  it('renders a loading skeleton while the snapshot is undefined', () => {
    mocks.snapshot = undefined;
    renderAt();
    expect(screen.getByLabelText('Loading match')).toBeInTheDocument();
  });

  // ── Wave 1 spectator UX (issue #101) ──────────────────────────────────────

  it('gives spectators a brand/home link and a clear CTA back into the app', () => {
    mocks.snapshot = VOLLEY_SNAPSHOT;
    mocks.meta = META;
    renderAt();

    const siteNav = screen.getByRole('navigation', { name: 'Site' });
    const home = within(siteNav).getByRole('link', { name: 'Score Easy home' });
    expect(home).toHaveAttribute('href', '/');
    expect(within(siteNav).getByRole('link', { name: 'Live now' })).toHaveAttribute('href', '/live');
    expect(within(siteNav).getByRole('link', { name: 'Score a match' })).toHaveAttribute('href', '/play');
  });

  it.each(['', '?tv=1'])('shares the ordinary watch link from the options menu on %s', async (search) => {
    mocks.snapshot = VOLLEY_SNAPSHOT;
    mocks.meta = META;
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(window, 'navigator', 'get').mockReturnValue(Object.assign(Object.create(navigator), { clipboard: { writeText } }));
    renderAt('ABC123', search);
    selectOption('Share live score');
    const sheet = within(screen.getByRole('dialog', { name: 'Share the live score' }));
    expect(sheet.getByLabelText('QR code to open the live match')).toBeInTheDocument();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    await act(async () => fireEvent.click(sheet.getByRole('button', { name: 'Copy link' })));
    expect(writeText).toHaveBeenCalledWith('https://scoreeasy.app/live/ABC123');
    expect(sheet.queryByRole('button', { name: 'Stop sharing' })).toBeNull();
    fireEvent.keyDown(sheet.getByRole('button', { name: 'Done' }), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Match options' })).toHaveFocus();
    expect(screen.getByTestId('current-search').textContent).toBe(search);
  });

  it.each(['Escape', 'backdrop'])('closes the TV options with %s before leaving the broadcast', (method) => {
    mocks.snapshot = VOLLEY_SNAPSHOT;
    mocks.meta = META;
    renderAt('ABC123', '?tv=1');
    const menu = screen.getByRole('button', { name: 'Match options' });
    fireEvent.click(menu);
    expect(menu).toHaveAttribute('aria-expanded', 'true');
    const firstRow = screen.getByRole('button', { name: 'Share live score' });
    expect(firstRow).toHaveFocus();
    if (method === 'Escape') fireEvent.keyDown(firstRow, { key: 'Escape' });
    else fireEvent.click(screen.getByRole('button', { name: 'Close sheet' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(menu).toHaveFocus();
    expect(menu).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByTestId('current-search').textContent).toBe('?tv=1');
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(screen.getByTestId('current-search').textContent).toBe('');
  });

  it('does not render the brand bar in kiosk mode', () => {
    mocks.snapshot = VOLLEY_SNAPSHOT;
    mocks.meta = META;
    renderAt('ABC123', '?kiosk=1');
    expect(screen.queryByRole('navigation', { name: 'Site' })).not.toBeInTheDocument();
  });

  it('exposes the live score + status to screen readers via a polite atomic region', () => {
    mocks.snapshot = VOLLEY_SNAPSHOT; // Reds 18, Blues 21, LIVE
    mocks.meta = META;
    renderAt();

    const bug = screen.getByRole('banner', { name: 'Match scorebug' });
    const live = bug.querySelector('[aria-live="polite"]');
    expect(live).not.toBeNull();
    expect(live).toHaveAttribute('aria-atomic', 'true');
    expect(live.textContent).toMatch(/Reds 18/);
    expect(live.textContent).toMatch(/Blues 21/);
    expect(live.textContent).toMatch(/live/i);
  });

  it('the spoken status flips to paused when the snapshot goes stale', () => {
    Date.now.mockReturnValue(VOLLEY_SNAPSHOT.lastEventAt + 91000);
    mocks.snapshot = VOLLEY_SNAPSHOT;
    mocks.meta = META;
    renderAt();

    const bug = screen.getByRole('banner', { name: 'Match scorebug' });
    const live = bug.querySelector('[aria-live="polite"]');
    expect(live.textContent).toMatch(/paused/i);
  });

  it('drives a timer re-render so the PAUSED cue appears even with no new data', () => {
    // Use fake timers with a real system clock so both Date.now() AND the
    // component's setInterval advance together. (vi.useFakeTimers replaces the
    // Date.now spy from beforeEach, so we drive time via setSystemTime here.)
    vi.useFakeTimers();
    try {
      // Fresh at render time: NOT stale yet.
      vi.setSystemTime(VOLLEY_SNAPSHOT.lastEventAt + 1000);
      mocks.snapshot = VOLLEY_SNAPSHOT;
      mocks.meta = META;
      renderAt();

      const bug = screen.getByRole('banner', { name: 'Match scorebug' });
      expect(within(bug).queryByText('Paused')).not.toBeInTheDocument();

      // Wall clock advances past the stale window, but NO new snapshot arrives.
      // Only the internal interval tick can surface PAUSED.
      vi.setSystemTime(VOLLEY_SNAPSHOT.lastEventAt + 95000);
      act(() => {
        vi.advanceTimersByTime(20000);
      });

      expect(within(bug).getByText('Paused')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows no connection banner while the socket is healthy', () => {
    mocks.snapshot = VOLLEY_SNAPSHOT;
    mocks.meta = META;
    mocks.connection = { isWebSocketConnected: true, hasEverConnected: true, connectionRetries: 0 };
    renderAt();
    expect(screen.queryByText(/reconnecting|offline/i)).not.toBeInTheDocument();
  });

  it('shows a reconnecting banner when the socket drops and is retrying', () => {
    mocks.snapshot = VOLLEY_SNAPSHOT;
    mocks.meta = META;
    mocks.connection = { isWebSocketConnected: false, hasEverConnected: true, connectionRetries: 2 };
    renderAt();
    const banner = screen.getByRole('status');
    expect(banner).toHaveAttribute('aria-live', 'polite');
    expect(banner.textContent).toMatch(/reconnecting/i);
  });

  it('shows an offline banner once retries exhaust the calm window', () => {
    mocks.snapshot = VOLLEY_SNAPSHOT;
    mocks.meta = META;
    mocks.connection = { isWebSocketConnected: false, hasEverConnected: true, connectionRetries: 12 };
    renderAt();
    // Target the banner by role (as the reconnecting test above): the scorebug pill
    // now also reads Offline (#317), so a bare text query would match both.
    const banner = screen.getByRole('status');
    expect(banner).toHaveAttribute('aria-live', 'polite');
    expect(banner.textContent).toMatch(/offline/i);
  });

  it.each([
    [{ isWebSocketConnected: false, hasEverConnected: true, connectionRetries: 2 }, 'Reconnecting'],
    [{ isWebSocketConnected: false, hasEverConnected: true, connectionRetries: 12 }, 'Offline'],
  ])('shows the %s pill in the phone scorebug instead of green Live when the connection drops (#317)', (connection, word) => {
    mocks.snapshot = VOLLEY_SNAPSHOT;
    mocks.meta = META;
    mocks.connection = connection;
    renderAt();
    const bug = screen.getByRole('banner', { name: 'Match scorebug' });
    expect(within(bug).getByText(word)).toBeInTheDocument();
    expect(within(bug).queryByText('Live')).not.toBeInTheDocument();
  });

  it('keeps Final in the phone pill when the connection drops on a finished match (#317)', () => {
    mocks.snapshot = { ...VOLLEY_SNAPSHOT, status: 'final' };
    mocks.meta = META;
    mocks.connection = { isWebSocketConnected: false, hasEverConnected: true, connectionRetries: 12 };
    renderAt();
    const bug = screen.getByRole('banner', { name: 'Match scorebug' });
    expect(within(bug).getByText('Final')).toBeInTheDocument();
    expect(within(bug).queryByText('Offline')).not.toBeInTheDocument();
  });

  it('gives the view tabs a >=44px touch target', () => {
    mocks.snapshot = VOLLEY_SNAPSHOT;
    mocks.meta = META;
    renderAt();
    const feedTab = screen.getByRole('tab', { name: 'Feed' });
    expect(feedTab.style.minHeight).toBe('44px');
  });
});


describe('period-aware spectator snapshots', () => {
  it.each(['football', 'basketball', 'hockey'])('shows the %s paused clock and per-period score, then resumes from its clock basis', sport => {
    const label = sport === 'football' ? '2nd half' : 'Q3';
    const periodClock = { sport, phase: 'playing', elapsed: 30, startedAt: null, duration: 60, periodIndex: 2, regulationCount: 4 };
    mocks.snapshot = { ...GOALS_SNAPSHOT, sport, servingTeam: undefined, periodLabel: label, periodClock, setScores: [{ a: 1, b: 0 }, { a: 2, b: 2 }], currentUnit: 3 };
    mocks.meta = { ...META, sport };
    const view = renderAt();
    expect(screen.getByRole('banner', { name: 'Match scorebug' })).toHaveTextContent(`${label} \u00b7 paused`);
    fireEvent.click(screen.getByRole('tab', { name: 'Scorecard' }));
    expect(screen.getByRole('table', { name: 'Period scores' })).toHaveTextContent('Reds');
    expect(screen.getByRole('table', { name: 'Period scores' })).toHaveTextContent('Blues');
    view.unmount();
    mocks.snapshot = { ...mocks.snapshot, periodClock: { ...periodClock, startedAt: 1000 } };
    vi.mocked(Date.now).mockReturnValue(11000);
    renderAt();
    expect(screen.getByRole('banner', { name: 'Match scorebug' })).toHaveTextContent(`${label} \u00b7 0:20`);
  });
});


it('shows the frozen terminal played time rather than projecting from the last scoring event', () => {
  mocks.snapshot = { ...GOALS_SNAPSHOT, status: 'final', resultType: 'abandoned', lastEventAt: 10000, periodLabel: '1st half',
    periodClock: { sport: 'football', phase: 'playing', elapsed: 30, startedAt: null, duration: 120, periodIndex: 0, regulationCount: 2, playedSeconds: 30 } };
  mocks.meta = META;
  renderAt();
  expect(screen.getByRole('banner', { name: 'Match scorebug' })).toHaveTextContent('0:30 played');
  expect(screen.getByRole('banner', { name: 'Match scorebug' })).toHaveTextContent(/abandoned/i);
});

vi.mock('../../utils/scoreCardImage', () => ({
  renderScoreCardImage: vi.fn(async () => new Blob(['score'], { type: 'image/png' })),
  scoreCardFilename: () => 'a-vs-b-scoreeasy.png',
}));

describe('end-game share on the spectator page', () => {
  beforeEach(() => {
    Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:scorecard'), configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true });
  });

  it.each([
    ['limited-overs win by runs', 150, 100],
    ['limited-overs win by wickets', 150, 151],
    ['tie on equal runs', 150, 150],
    ['Test with no verdict in the snapshot', 210, 190],
  ])('cricket final (%s) shares a neutral score-only card, never a margin or a winner', (_label, pointsA, pointsB) => {
    const { model } = finalShareModel(
      { sport: 'cricket', status: 'final', pointsA, pointsB, setsA: 0, setsB: 0, setScores: [] },
      'India', 'Australia',
    );
    expect(model).toMatchObject({
      outcome: 'draw',
      winnerSide: null,
      team1: { name: 'India', score: String(pointsA) },
      team2: { name: 'Australia', score: String(pointsB) },
      chips: [],
    });
    expect(model.headline).not.toMatch(/won|tied|drawn/i);
    expect(model.detail || '').not.toMatch(/won by/i);
    expect(model.ariaSummary).not.toMatch(/won/i);
  });

  it('a final scorecard offers the Kit Craft share sheet; a live one does not', async () => {
    mocks.snapshot = { ...GOALS_SNAPSHOT, status: 'final' };
    mocks.meta = { ...META, sport: 'football' };
    mocks.paginated = { results: [], status: 'Exhausted', loadMore: vi.fn(), isLoading: false };
    renderAt('ABC123', '?kiosk=1');

    const card = screen.getByRole('region', { name: 'Line score' });
    fireEvent.click(within(card).getByRole('button', { name: 'Share score card' }));
    const sheet = await screen.findByRole('dialog', { name: 'Share score card' });
    expect(within(sheet).getByRole('img', { name: /preview/i })).toHaveAttribute('src', 'blob:scorecard');
  });

  it('a live scorecard has no share control mid-match', () => {
    mocks.snapshot = GOALS_SNAPSHOT; // status 'live'
    mocks.meta = { ...META, sport: 'football' };
    mocks.paginated = { results: [], status: 'Exhausted', loadMore: vi.fn(), isLoading: false };
    renderAt('ABC123', '?kiosk=1');
    expect(screen.queryByRole('button', { name: 'Share score card' })).toBeNull();
  });

  it('a finished kabaddi watch offers the share sheet with the breakdown card', async () => {
    const { applyRaid, createKabaddiState, finish: finishKabaddi, startHalf } = await import('../../utils/kabaddiEngine');
    const { default: KabaddiWatch } = await import('./live/KabaddiWatch');
    const rules = { ...resolveKabaddiRules('quick'), end: { kind: 'target', points: 1 } };
    const started = startHalf(createKabaddiState({ presetId: 'custom', rules, names: ['Reds', 'Blues'] }));
    const reviewed = applyRaid(started, { id: 'r-0', type: 'touch', count: 1 });
    expect(reviewed.phase).toBe('finishReview');
    const match = { state: finishKabaddi(reviewed), rosters: [[], []] };

    render(<KabaddiWatch match={match} now={Date.now()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Share score card' }));
    const sheet = await screen.findByRole('dialog', { name: 'Share score card' });
    expect(within(sheet).getByRole('img', { name: /preview/i })).toHaveAttribute('src', 'blob:scorecard');
  });
});
