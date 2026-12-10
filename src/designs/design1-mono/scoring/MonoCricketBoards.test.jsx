import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { cricketFinishSeed } from '../../../test/cricketFinishFixtures';
import { deriveTeamColours } from '../../../lib/teamColour';
import { loadSportTournaments } from '../../../utils/storage';
import Limited from './MonoCricketLiveScore';
import Test from './MonoCricketTestLiveScore';

const sharing = vi.hoisted(() => ({ descriptor: null }));

vi.mock('convex/react', () => ({
  useConvex: () => ({ query: async () => null }), useMutation: () => vi.fn() }));
vi.mock('../../../hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: false }) }));
vi.mock('../../../hooks/useLiveBroadcast', () => ({ useLiveBroadcast: () => ({ isLive: false, point: vi.fn(), undo: vi.fn(), finalize: vi.fn() }) }));
vi.mock('../../../lib/live/liveSession', () => ({ getConsent: () => 'declined' }));
vi.mock('../live/LiveBroadcastBar', () => ({ default: ({ descriptor }) => { sharing.descriptor = descriptor; return null; } }));

function mount(test = false, amend = () => {}) {
  const data = cricketFinishSeed(test ? 'test-tournament' : 'tournament');
  const match = data.se_cricket[0].matches[0];
  match.team1Color = '#2563eb';
  match.team2Color = '#fbbf24';
  if (test) {
    match.draftState.currentInningsIndex = 2;
    match.draftState.innings[0].runs = 200;
    match.draftState.innings[1].runs = 150;
    Object.assign(match.draftState.innings[2], { runs: 20, wickets: 0, balls: 3, allOut: false });
  } else {
    match.format.overs = 20;
    Object.assign(match.draftState.scores.team1, { runs: 164, balls: 120 });
    Object.assign(match.draftState.scores.team2, { runs: 80, balls: 75 });
  }
  amend(match);
  Object.entries(data).forEach(([key, value]) => localStorage.setItem(key, JSON.stringify(value)));
  return render(<MemoryRouter initialEntries={['/cricket/tournament/100/match/m1/score']}><Routes><Route path="/:sport/tournament/:id/match/:matchId/score" element={test ? <Test /> : <Limited />} /></Routes></MemoryRouter>);
}

function writeLegacyTeam2Sequence(match, team2States, freeHits = []) {
  const states = team2States.map((team2, index) => ({
    timestamp: 1000 + index,
    scores: {
      ...match.draftState.scores,
      team2: { ...match.draftState.scores.team2, ...team2 },
    },
    battingTeam: 2,
    innings: 2,
    freeHit: freeHits[index] || false,
  }));
  match.draftState.history = states.slice(0, -1).map((state) => structuredClone(state));
  match.draftState.scores = structuredClone(states.at(-1).scores);
  match.draftState.freeHit = states.at(-1).freeHit;
  delete match.draftState.ballLog;
  delete match.draftState.pendingExtra;
}

async function readAutosavedBallLog() {
  let draft;
  await vi.waitFor(() => {
    draft = loadSportTournaments('se_cricket')[0].matches[0].draftState;
    expect(Array.isArray(draft.ballLog)).toBe(true);
  });
  return draft.ballLog;
}

function overPipLabels() {
  return Array.from(screen.getByRole('group', { name: 'Over deliveries' })
    .querySelectorAll('.mono-over-pip:not(.mono-over-pip-empty)'))
    .map((pip) => pip.textContent);
}

beforeEach(() => { localStorage.clear(); });

describe('aggregate cricket boards', () => {
  it.each([false, true])('shares the private cricket accumulators before any live event (Test=%s)', async (test) => {
    mount(test);
    await screen.findAllByText(test ? '3rd Innings' : 'Beta batting');
    expect(sharing.descriptor.snapshot).toMatchObject(test
      ? { pointsA: 220, pointsB: 150, currentUnit: 3 }
      : { pointsA: 164, pointsB: 80, currentUnit: 2 });
  });
  it('keeps tournament controls lean and colours the batting side from saved identity', async () => {
    const { container } = mount();
    await screen.findByText('Beta batting');
    expect(container.querySelector('[data-cricket-board]')).toHaveAttribute('data-batting', 'b');
    expect(container.querySelector('[data-cricket-board]')).toHaveStyle({ '--team-b-core': deriveTeamColours('#2563eb', '#fbbf24').B.core });
    expect(screen.getByRole('region', { name: 'Batting innings' }).querySelector('.cricket-mark, .dot')).toBeNull();
    expect(screen.getByRole('region', { name: 'Innings facts' })).toHaveTextContent('Alpha164/0');
    expect(container.querySelector('.ck-players')).not.toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Over deliveries' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Extras' }));
    expect(screen.getByRole('button', { name: 'Wide (+1)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'No Ball (+1)' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close sheet' }));
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
  });

  it('shows a tournament undo hint from the stored snapshot and restores the same score', async () => {
    mount(false, match => {
      match.draftState.history = [{ scores: structuredClone(match.draftState.scores), battingTeam: 2, innings: 2, freeHit: false }];
      match.draftState.scores.team2 = { ...match.draftState.scores.team2, runs: 84, balls: 76 };
    });
    await screen.findByText(/Back to 12.3 · 80\/0/);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByText('Target 165')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Batting innings' })).toHaveTextContent('NEED 85');
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
  });

  it('coalesces a legacy wide followed by off-ball runs into one extra entry', async () => {
    mount(false, match => {
      writeLegacyTeam2Sequence(match, [
        { runs: 80, balls: 75, wickets: 0 },
        { runs: 81, balls: 75, wickets: 0 },
        { runs: 83, balls: 75, wickets: 0 },
      ]);
    });
    await screen.findByText('Beta batting');

    expect(await readAutosavedBallLog()).toEqual([
      { type: 'extra', extraType: 'wide', value: 3, innings: 2, battingTeam: 2 },
    ]);
    expect(overPipLabels()).toEqual(['Wd']);
  });

  it('coalesces a legacy no-ball followed by off-ball runs into one extra entry', async () => {
    mount(false, match => {
      match.format.freeHit = true;
      writeLegacyTeam2Sequence(match, [
        { runs: 80, balls: 75, wickets: 0 },
        { runs: 81, balls: 75, wickets: 0 },
        { runs: 83, balls: 75, wickets: 0 },
      ], [false, true, true]);
    });
    await screen.findByText('Beta batting');

    expect(await readAutosavedBallLog()).toEqual([
      expect.objectContaining({ type: 'extra', value: 3, innings: 2, battingTeam: 2 }),
    ]);
    expect(overPipLabels()).toHaveLength(1);
  });

  it('keeps genuinely consecutive legacy wides as separate entries', async () => {
    mount(false, match => {
      writeLegacyTeam2Sequence(match, [
        { runs: 80, balls: 75, wickets: 0 },
        { runs: 81, balls: 75, wickets: 0 },
        { runs: 82, balls: 75, wickets: 0 },
      ]);
    });
    await screen.findByText('Beta batting');

    expect(await readAutosavedBallLog()).toEqual([
      { type: 'extra', extraType: 'wide', value: 1, innings: 2, battingTeam: 2 },
      { type: 'extra', extraType: 'wide', value: 1, innings: 2, battingTeam: 2 },
    ]);
    expect(overPipLabels()).toEqual(['Wd', 'Wd']);
  });

  it('keeps deriving legacy legal runs and wickets unchanged', async () => {
    mount(false, match => {
      writeLegacyTeam2Sequence(match, [
        { runs: 80, balls: 75, wickets: 0 },
        { runs: 82, balls: 76, wickets: 0 },
        { runs: 82, balls: 77, wickets: 1 },
      ]);
    });
    await screen.findByText('Beta batting');

    expect(await readAutosavedBallLog()).toEqual([
      { type: 'runs', value: 2, innings: 2, battingTeam: 2 },
      { type: 'wicket', value: 0, innings: 2, battingTeam: 2 },
    ]);
    expect(overPipLabels()).toEqual(['2', 'W']);
  });

  it('shows tournament innings 1 pace, overs left and projection from ball one', async () => {
    mount(false, match => {
      match.draftState.innings = 1;
      match.draftState.battingTeam = 1;
      match.draftState.scores.team1 = { runs: 0, balls: 0, wickets: 0, allOut: false };
      match.draftState.scores.team2 = { runs: 0, balls: 0, wickets: 0, allOut: false };
      match.draftState.history = [];
      match.draftState.ballLog = [];
    });
    await screen.findByText('Alpha batting');
    const pace = () => screen.getByTestId('innings1-pace');
    expect(pace()).toHaveTextContent('CRR 0.00');
    expect(pace()).toHaveTextContent('20 ov left');
    expect(pace()).toHaveTextContent('Proj —');
    expect(screen.queryByTestId('chase-need')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Four runs' }));
    expect(pace()).toHaveTextContent('CRR 24.00');
    expect(pace()).toHaveTextContent('19.5 ov left');
    expect(pace()).toHaveTextContent('Proj 480');
  });

  it('shows tournament ball-count pace when the format has no over cap', async () => {
    mount(false, match => {
      match.format = { ...match.format, trackOvers: false, overs: null, maxBalls: 100 };
      match.draftState.innings = 1;
      match.draftState.battingTeam = 1;
      match.draftState.scores.team1 = { runs: 0, balls: 0, wickets: 0, allOut: false };
      match.draftState.scores.team2 = { runs: 0, balls: 0, wickets: 0, allOut: false };
    });
    await screen.findByText('Alpha batting');
    const pace = () => screen.getByTestId('innings1-pace');
    expect(pace()).toHaveTextContent('100 balls left');
    expect(pace()).toHaveTextContent('Proj —');

    fireEvent.click(screen.getByRole('button', { name: 'Four runs' }));
    expect(pace()).toHaveTextContent('99 balls left');
    expect(pace()).toHaveTextContent('Proj 400');
  });

  it('keeps the tournament innings 2 chase row unchanged', async () => {
    mount();
    await screen.findByText('Beta batting');
    expect(screen.queryByTestId('innings1-pace')).not.toBeInTheDocument();
    const chase = screen.getByTestId('chase-need');
    expect(chase).toHaveTextContent('NEED 85 OFF 45');
    expect(chase).toHaveTextContent('RRR 11.33');
    expect(chase).toHaveTextContent('Target 165');
  });

  it('shows Test innings 1 CRR without overs-left or projection noise', async () => {
    mount(true, match => {
      match.draftState.currentInningsIndex = 0;
      match.draftState.innings = [
        { teamId: 'A', runs: 0, balls: 0, wickets: 0, allOut: false, declared: false },
        { teamId: 'B', runs: 0, balls: 0, wickets: 0, allOut: false, declared: false },
        { teamId: 'A', runs: 0, balls: 0, wickets: 0, allOut: false, declared: false },
        { teamId: 'B', runs: 0, balls: 0, wickets: 0, allOut: false, declared: false },
      ];
    });
    await screen.findByText('Alpha batting');
    const pace = () => screen.getByTestId('innings1-pace');
    expect(pace()).toHaveTextContent('CRR 0.00');
    expect(pace()).not.toHaveTextContent('ov left');
    expect(pace()).not.toHaveTextContent('Proj');

    fireEvent.click(screen.getByRole('button', { name: 'Four runs' }));
    expect(pace()).toHaveTextContent('CRR 24.00');
  });

  it('adds CRR beside the Test innings 2 lead or trail line', async () => {
    mount(true, match => {
      match.draftState.currentInningsIndex = 1;
      match.draftState.innings = [
        { teamId: 'A', runs: 200, balls: 300, wickets: 10, allOut: true, declared: false },
        { teamId: 'B', runs: 80, balls: 240, wickets: 4, allOut: false, declared: false },
        { teamId: 'A', runs: 0, balls: 0, wickets: 0, allOut: false, declared: false },
        { teamId: 'B', runs: 0, balls: 0, wickets: 0, allOut: false, declared: false },
      ];
    });
    await screen.findByText('Beta batting');
    const context = screen.getByText('Trail by 120 runs');
    expect(context.closest('.ck-hero-chase')).toHaveTextContent('· CRR 2.00');
  });

  it('shows Super Over innings 1 balls left without rate noise', async () => {
    mount(false, match => {
      match.draftState.superOverPhase = 'team1_batting';
      match.draftState.superOver = {
        team1: { runs: 3, balls: 2, wickets: 0 },
        team2: { runs: 0, balls: 0, wickets: 0 },
      };
      match.draftState.superOverHistory = [];
    });
    await screen.findByRole('button', { name: 'Extras' });
    expect(screen.getByTestId('innings1-pace')).toHaveTextContent('4 balls left');
    expect(screen.getByTestId('innings1-pace')).not.toHaveTextContent('CRR');
    expect(screen.queryByTestId('chase-need')).not.toBeInTheDocument();
  });

  it('keeps the Super Over innings 2 chase row unchanged', async () => {
    mount(false, match => {
      match.draftState.superOverPhase = 'team2_batting';
      match.draftState.superOver = {
        team1: { runs: 8, balls: 6, wickets: 1 },
        team2: { runs: 2, balls: 1, wickets: 0 },
      };
      match.draftState.superOverHistory = [];
    });
    await screen.findByRole('button', { name: 'Extras' });
    expect(screen.queryByTestId('innings1-pace')).not.toBeInTheDocument();
    const chase = screen.getByTestId('chase-need');
    expect(chase).toHaveTextContent('NEED 7 OFF 5');
    expect(chase).toHaveTextContent('RRR 8.40');
    expect(chase).toHaveTextContent('Target 9');
  });

  it.each([{ first: 200, second: 150, label: 'Lead by 70 runs' }, { first: 100, second: 200, label: 'Trail by 80 runs' }])('renders Test innings and $label without a lead colour', async ({ first, second, label }) => {
    mount(true, match => { match.draftState.innings[0].runs = first; match.draftState.innings[1].runs = second; });
    await screen.findAllByText('3rd Innings');
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getByText(label).closest('.ck-hero-chase')).toHaveTextContent('· CRR 40.00');
    fireEvent.click(screen.getByRole('button', { name: 'Match options' }));
    expect(screen.getByRole('menuitem', { name: 'Declare innings' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'End as draw' })).toBeInTheDocument();
  });

  it('stores O(1) ballLogLength instead of cloning full ballLog per snapshot and advances caption on a wide after an over boundary', async () => {
    let now = 1000;
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => {
      now += 250;
      return now;
    });
    try {
      mount(false, match => {
        match.draftState.innings = 1;
        match.draftState.battingTeam = 1;
        match.draftState.scores.team1 = { runs: 0, balls: 0, wickets: 0 };
        match.draftState.scores.team2 = { runs: 0, balls: 0, wickets: 0 };
        match.draftState.history = [];
        match.draftState.ballLog = [];
      });
      await screen.findByText('Alpha batting');
      for (let i = 0; i < 6; i++) {
        fireEvent.click(screen.getByRole('button', { name: '0 runs' }));
      }
      expect(document.querySelector('.ck-over-caption strong')).toHaveTextContent('Over 1');

      // Wide after 6 legal balls belongs to Over 2.
      fireEvent.click(screen.getByRole('button', { name: 'Extras' }));
      fireEvent.click(screen.getByRole('button', { name: 'Wide (+1)' }));
      fireEvent.click(screen.getByRole('button', { name: 'None' }));
      expect(document.querySelector('.ck-over-caption strong')).toHaveTextContent('Over 2');
      expect(document.querySelector('.ck-over-caption small')).toHaveTextContent('1 run');

      const stored = loadSportTournaments('se_cricket')[0].matches[0].draftState;
      expect(stored.history.length).toBeGreaterThan(0);
      for (const snap of stored.history) {
        expect(snap.ballLog).toBeUndefined();
        expect(typeof snap.ballLogLength).toBe('number');
      }
    } finally {
      nowSpy.mockRestore();
    }
  });
});
