import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MonoTennisLiveScore from './MonoTennisLiveScore';
import MonoGoalsLiveScore from './MonoGoalsLiveScore';
import { ScoringCompletionContext } from './scoringCompletionContext';
import { confirmEarlyFinish } from '../../../test/confirmEarlyFinish';

// Kit Craft finish (2026-12-06): every tournament scorer lands a completed match on the
// FULL-TIME result route. Cancelling or exiting an incomplete match still goes to the bracket.

const h = vi.hoisted(() => ({
  sport: '', tournament: null, stored: null,
  save: vi.fn(), point: vi.fn(), undo: vi.fn(), finalize: vi.fn(), complete: vi.fn(),
}));
vi.mock('react-router-dom', () => ({
  useParams: () => ({ sport: h.sport, id: '1', matchId: 'm1' }),
  useNavigate: () => h.complete,
}));
vi.mock('convex/react', () => ({
  useConvex: () => ({ query: async () => null }), useMutation: () => vi.fn() }));
vi.mock('../../../hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: false }) }));
vi.mock('../../../utils/storage', () => ({
  loadSportTournaments: () => [h.tournament],
  saveSportTournament: (...args) => h.save(...args),
  loadData: (_key, fallback) => fallback,
  saveData: vi.fn(() => true), clearData: vi.fn(), saveQuickMatch: vi.fn(() => true),
}));
vi.mock('../../../hooks/useLiveBroadcast', () => ({
  useLiveBroadcast: () => ({ point: h.point, undo: h.undo, finalize: h.finalize, reset: vi.fn(), isLive: false }),
}));
vi.mock('../../../lib/live/liveSession', () => ({ getConsent: () => 'accepted' }));
vi.mock('../live/LiveBroadcastBar', () => ({ default: () => null }));
vi.mock('../utils/confetti', () => ({ triggerConfetti: vi.fn() }));

const resultPath = (sport) => `/${sport}/tournament/1/match/m1/result`;
const bracketPath = (sport) => `/${sport}/tournament/1`;

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  h.stored = null;
  h.save.mockImplementation((_key, tournament) => { h.stored = structuredClone(tournament); return true; });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

function seedTournament(sport, format, match) {
  h.sport = sport;
  h.tournament = {
    id: 1, format, teams: [{ id: 'a', name: 'Alpha' }, { id: 'b', name: 'Beta' }],
    matches: [{ id: 'm1', team1Id: 'a', team2Id: 'b', ...match }], knockoutMatches: [],
  };
}

describe('tournament completion lands on the result route', () => {
  it('tennis finishes to the result screen', () => {
    seedTournament('tennis', { sets: 1 }, {
      status: 'in-progress',
      draftState: {
        sets: [{ games1: 6, games2: 0, points1: 0, points2: 0, completed: true }],
        history: [{ currentSet: 0, sets: [{ games1: 5, games2: 0, points1: 40, points2: 0, completed: false }] }],
      },
    });
    render(<ScoringCompletionContext.Provider value={h.complete}><MonoTennisLiveScore /></ScoringCompletionContext.Provider>);
    fireEvent.click(screen.getByRole('button', { name: /Finish/ }));
    confirmEarlyFinish();
    act(() => { vi.advanceTimersByTime(350); });
    expect(h.stored.matches[0].status).toBe('completed');
    expect(h.complete).toHaveBeenCalledWith(resultPath('tennis'));
    expect(h.complete).not.toHaveBeenCalledWith(bracketPath('tennis'));
  });

  it('football finishes to the result screen', () => {
    seedTournament('football', { mode: 'free' }, {
      status: 'in-progress',
      draftState: { scoringStarted: true, score1: 2, score2: 1, history: [{ score1: 0, score2: 0 }] },
    });
    render(<ScoringCompletionContext.Provider value={h.complete}><MonoGoalsLiveScore /></ScoringCompletionContext.Provider>);
    fireEvent.click(screen.getByRole('button', { name: /Finish/ }));
    confirmEarlyFinish();
    act(() => { vi.advanceTimersByTime(350); });
    expect(h.stored.matches[0]).toMatchObject({ status: 'completed', score1: 2, score2: 1 });
    expect(h.complete).toHaveBeenCalledWith(resultPath('football'));
    expect(h.complete).not.toHaveBeenCalledWith(bracketPath('football'));
  });

  it('kabaddi finishes to the result screen', () => {
    seedTournament('kabaddi', { mode: 'free' }, {
      status: 'in-progress',
      draftState: { scoringStarted: true, score1: 34, score2: 31, history: [{ score1: 0, score2: 0 }] },
    });
    render(<ScoringCompletionContext.Provider value={h.complete}><MonoGoalsLiveScore /></ScoringCompletionContext.Provider>);
    fireEvent.click(screen.getByRole('button', { name: /Finish/ }));
    confirmEarlyFinish();
    act(() => { vi.advanceTimersByTime(350); });
    expect(h.stored.matches[0]).toMatchObject({ status: 'completed', score1: 34, score2: 31 });
    expect(h.complete).toHaveBeenCalledWith(resultPath('kabaddi'));
  });

  it('reopening a completed match in the scorer bounces to the result screen', () => {
    seedTournament('football', { mode: 'free' }, {
      status: 'completed', score1: 2, score2: 1, winner: 'a', draftState: undefined,
    });
    render(<ScoringCompletionContext.Provider value={h.complete}><MonoGoalsLiveScore /></ScoringCompletionContext.Provider>);
    expect(h.complete).toHaveBeenCalledWith(resultPath('football'));
  });

  it('discarding an incomplete match still returns to the bracket', () => {
    seedTournament('football', { mode: 'free' }, {
      status: 'in-progress',
      draftState: { scoringStarted: true, score1: 1, score2: 0, history: [{ score1: 0, score2: 0 }] },
    });
    render(<ScoringCompletionContext.Provider value={h.complete}><MonoGoalsLiveScore /></ScoringCompletionContext.Provider>);
    fireEvent.click(screen.getByRole('button', { name: 'Match options' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard match' }));
    const dialog = screen.getByRole('dialog', { name: 'Discard changes?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Discard' }));
    act(() => {
      vi.advanceTimersByTime(350);
    });
    expect(h.complete).not.toHaveBeenCalledWith(expect.stringContaining('/result'));
    expect(h.complete).toHaveBeenCalledWith(bracketPath('football'));
  });
});
