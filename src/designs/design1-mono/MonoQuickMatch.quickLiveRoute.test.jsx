import { matchStorageKey } from '../../utils/accountStorage';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import MonoQuickMatch from './MonoQuickMatch';
import { resolveGameResumePath } from './index.jsx';

// Issue #120: Sets and Goals quick matches resume at the canonical
// /<sport>/quick/live/<matchId> URL (per-matchId draft), while the bare
// /<sport>/quick route and the legacy ?resume=<id> spelling keep working.

vi.mock('convex/react', () => ({
  useConvex: () => ({ query: async () => null }), useQuery: () => undefined, useMutation: () => vi.fn() }));
vi.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: false, cloudAuthAvailable: false }) }));
vi.mock('../../hooks/useLiveBroadcast', () => ({ useLiveBroadcast: () => ({ isLive: false, point: vi.fn(), undo: vi.fn(), finalize: vi.fn(), reset: vi.fn() }) }));

function PathProbe() {
  const location = useLocation();
  return <p data-testid="path">{location.pathname}</p>;
}

function open(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <PathProbe />
      <Routes>
        <Route path="/:sport/quick" element={<MonoQuickMatch />} />
        <Route path="/:sport/quick/live/:matchId" element={<MonoQuickMatch />} />
      </Routes>
    </MemoryRouter>,
  );
}

function seedDraft(sport, id, overrides = {}) {
  const draft = {
    sport, quickMatchId: id, phase: 'scoring',
    team1Name: 'Royals', team2Name: 'Strikers',
    format: { type: 'single', target: 25 },
    vScore1: 0, vScore2: 0, gScore1: 0, gScore2: 0,
    currentSet: 0, sets: [{ score1: 0, score2: 0, completed: false }],
    vScoreHistory: [], gScoreHistory: [],
    updatedAt: '2026-10-22T00:00:00Z',
    ...overrides,
  };
  localStorage.setItem(matchStorageKey(`se_quickmatch_draft_${sport}_${id}`), JSON.stringify(draft));
  return draft;
}

beforeEach(() => { cleanup(); localStorage.clear(); });

describe('quick live deep-link routes (#120)', () => {
  it('resumes a Sets draft by matchId at the canonical live URL', async () => {
    seedDraft('volleyball', 77, { vScore1: 12, vScore2: 9, sets: [{ score1: 12, score2: 9, completed: false }] });
    open('/volleyball/quick/live/77');

    const point = await screen.findByRole('button', { name: 'Add point for Royals' });
    expect(point).toHaveTextContent('12');
    expect(screen.getByTestId('path')).toHaveTextContent('/volleyball/quick/live/77');
  });

  it('resumes a Goals draft by matchId at the canonical live URL', async () => {
    seedDraft('football', 88, { gScore1: 2, gScore2: 1, gScoreHistory: [{ team: 1, value: 1 }, { team: 1, value: 1 }, { team: 2, value: 1 }] });
    open('/football/quick/live/88');

    expect(await screen.findByRole('button', { name: 'Add 1 to Royals' })).toHaveTextContent('2');
    expect(screen.getByTestId('path')).toHaveTextContent('/football/quick/live/88');
  });

  it('still restores via the legacy ?resume=<id> spelling', async () => {
    seedDraft('volleyball', 55, { vScore1: 4, sets: [{ score1: 4, score2: 0, completed: false }] });
    open('/volleyball/quick?resume=55');

    expect(await screen.findByRole('button', { name: 'Add point for Royals' })).toHaveTextContent('4');
  });

  it('bare quick restore still finishes to the result screen with Rematch', async () => {
    seedDraft('football', 66, { gScore1: 1, gScoreHistory: [{ team: 1, value: 1 }] });
    open('/football/quick');
    fireEvent.click(await screen.findByRole('button', { name: 'Finish' }));
    fireEvent.click(screen.getByRole('button', { name: 'End match' }));
    expect(await screen.findByRole('button', { name: 'Rematch' })).toBeInTheDocument();
  });

  it('starting a fresh Sets match lands on its canonical live URL, avoids resume toast, and Rematch stays live', async () => {
    open('/volleyball/quick');
    fireEvent.click(await screen.findByRole('button', { name: /Start volleyball/i }));

    await waitFor(() => expect(screen.getByTestId('path').textContent).toMatch(/^\/volleyball\/quick\/live\/.+/));
    const firstPath = screen.getByTestId('path').textContent;
    expect(screen.queryByText(/Resumed your in-progress quick match/i)).toBeNull();
    const point = await screen.findByRole('button', { name: 'Add point for Team A' });
    fireEvent.click(point);
    expect(point).toHaveTextContent('1');

    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    fireEvent.click(screen.getByRole('button', { name: 'End match' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Rematch' }));
    await waitFor(() => {
      const nextPath = screen.getByTestId('path').textContent;
      expect(nextPath).toMatch(/^\/volleyball\/quick\/live\/.+/);
      expect(nextPath).not.toBe(firstPath);
    });
    expect(await screen.findByRole('button', { name: 'Add point for Team A' })).toHaveTextContent('0');
  });
});

describe('legacy /game/:id resume resolution (#120)', () => {
  it('resolves Sets and Goals drafts to their canonical live URLs', () => {
    seedDraft('volleyball', 91);
    seedDraft('football', 92);
    expect(resolveGameResumePath(91)).toBe('/volleyball/quick/live/91');
    expect(resolveGameResumePath(92)).toBe('/football/quick/live/92');
  });

  it('returns null for an unknown id', () => {
    expect(resolveGameResumePath('nope')).toBeNull();
  });
});
