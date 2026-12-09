import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

// Issue #107: the tournament (limited-overs) scorer adopts the quick/Test
// scorers' one-tap bye/leg-bye extras (legal deliveries), and the Super Over
// gains the same snapshot-undo the main innings has. Also pins the
// loading-vs-not-found split for a stale match id.

const h = vi.hoisted(() => ({
  saveSpy: vi.fn(() => true),
  draft: null,
  tournamentId: '1',
  match: null,
  makeTournament: () => ({
    id: 1,
    teams: [{ id: 1, name: 'Alpha' }, { id: 2, name: 'Beta' }],
    matches: [{
      id: 'm1',
      team1Id: 1,
      team2Id: 2,
      format: {
        preset: 'custom', overs: 5, players: 6, solo: true,
        totalInnings: 2, trackOvers: true, freeHit: true,
        powerplay: [], lastManStands: false, trialBall: false,
        oneTipOneHand: false, declaration: false, followOn: false,
      },
      ...(h.draft ? { draftState: h.draft } : {}),
    }],
    knockoutMatches: [],
  }),
}));

vi.mock('convex/react', () => ({
  useConvex: () => ({ query: async () => null }), useMutation: () => vi.fn() }));
vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  useParams: () => ({ sport: 'cricket', id: h.tournamentId, matchId: 'm1' }),
  useLocation: () => ({ pathname: '/cricket/1/m1', search: '' }),
}));
vi.mock('../../../hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: false }) }));
vi.mock('../../../utils/storage', () => ({
  loadSportTournaments: () => (h.match === null ? [h.makeTournament()] : []),
  saveSportTournament: h.saveSpy,
  loadData: vi.fn((_key, def) => def),
  saveData: vi.fn(() => true),
}));

try { delete globalThis.ontouchstart; } catch { /* ignore */ }
try {
  Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 0 });
} catch { /* ignore */ }

const { default: MonoCricketLiveScore } = await import('./MonoCricketLiveScore.jsx');

beforeEach(() => {
  h.saveSpy.mockClear();
  h.draft = null;
  h.tournamentId = '1';
  h.match = null;
});

async function renderScorer() {
  const utils = render(<MonoCricketLiveScore />);
  await screen.findByRole('button', { name: 'Extras' });
  const runs = () => utils.container.querySelector('.mono-scorer-score-value')?.textContent.match(/^\d+\/\d+/)?.[0];
  const overs = () => utils.container.querySelector('.mono-scorer-main-score')?.textContent;
  return { ...utils, runs, overs };
}

describe('tournament cricket bye/leg-bye (#107)', () => {
  it('records a bye as +1 run on a legal ball, and undo rewinds it', async () => {
    const { runs, overs } = await renderScorer();
    expect(runs()).toBe('0/0');

    fireEvent.click(screen.getByRole('button', { name: 'Extras' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bye (+1)' }));
    expect(runs()).toBe('1/0');
    expect(overs()).toContain('0.1 / 5 ov');

    // Undo (bottom bar) restores the pre-bye snapshot.
    fireEvent.click(screen.getByRole('button', { name: /Undo/ }));
    expect(runs()).toBe('0/0');
    expect(overs()).toContain('0 / 5 ov');
  });

  it('records a leg-bye the same way, without arming a free hit', async () => {
    const { runs, overs } = await renderScorer();

    fireEvent.click(screen.getByRole('button', { name: 'Extras' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leg-bye (+1)' }));
    expect(runs()).toBe('1/0');
    expect(overs()).toContain('0.1 / 5 ov');
    expect(overs()).not.toContain('FREE HIT');
  });
});

describe('Super Over undo (#107)', () => {
  it('undoes the last Super Over ball from its snapshot history', async () => {
    h.draft = {
      scores: {
        team1: { runs: 5, balls: 6, wickets: 0, allOut: false },
        team2: { runs: 5, balls: 6, wickets: 0, allOut: false },
      },
      battingTeam: 2,
      innings: 2,
      history: [],
      freeHit: false,
      pendingExtra: null,
      trialBallUsed: false,
      superOverPhase: 'team1_batting',
      superOver: {
        team1: { runs: 3, balls: 2, wickets: 0 },
        team2: { runs: 0, balls: 0, wickets: 0 },
      },
      superOverPendingExtra: null,
      superOverHistory: [{
        superOver: {
          team1: { runs: 1, balls: 1, wickets: 0 },
          team2: { runs: 0, balls: 0, wickets: 0 },
        },
        superOverPendingExtra: null,
        superOverPhase: 'team1_batting',
      }],
    };
    const { runs } = await renderScorer();
    expect(runs()).toBe('3/0');

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(runs()).toBe('1/0');
    // Kit BoardBar keeps Undo visible but disabled once the trail is exhausted.
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
  });
});

describe('loading vs not-found (#107)', () => {
  it('shows match-not-found recovery instead of Loading… for a stale link', async () => {
    h.tournamentId = '999';
    render(<MonoCricketLiveScore />);

    expect(await screen.findByText('Match not found')).toBeInTheDocument();
    expect(screen.queryByText('Loading...')).toBeNull();
  });
});
