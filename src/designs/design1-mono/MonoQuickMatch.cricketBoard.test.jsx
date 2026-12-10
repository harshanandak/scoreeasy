import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { deriveTeamColours } from '../../lib/teamColour';
import { readFileSync } from 'node:fs';

const state = vi.hoisted(() => ({ draft: null, saved: null }));
vi.mock('convex/react', () => ({
  useConvex: () => ({ query: async () => null }), useMutation: () => vi.fn(), useQuery: () => undefined }));
vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(), useParams: () => ({ sport: 'cricket' }),
  useLocation: () => ({ pathname: '/cricket/quick', search: '' }),
  useSearchParams: () => [new URLSearchParams('resume=3003'), vi.fn()],
}));
vi.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: false, cloudAuthAvailable: false }) }));
vi.mock('../../hooks/useLiveBroadcast', () => ({ useLiveBroadcast: () => ({ point: vi.fn(), undo: vi.fn(), finalize: vi.fn(), reset: vi.fn(), isLive: false }) }));
vi.mock('../../lib/live/liveSession', () => ({ getConsent: () => 'declined', setConsent: vi.fn(), loadSession: () => null, saveSession: vi.fn() }));
vi.mock('../../utils/storage', () => ({
  listDataKeys: () => [],
  loadData: (key, fallback) => key === 'se_quickmatch_draft_cricket_3003' ? state.draft : fallback,
  loadQuickMatch: () => null, saveQuickMatch: () => true, clearData: vi.fn(),
  isStaleQuickMatchDraft: () => false,
  saveData: (key, value) => { if (key === 'se_quickmatch_draft_cricket_3003') state.saved = structuredClone(value); return true; },
}));

const { default: MonoQuickMatch } = await import('./MonoQuickMatch');

it('fits the six primary run keys in the finalized 3x2 big5 grid', async () => {
  const style = document.createElement('style');
  style.textContent = readFileSync(`${import.meta.dirname}/scoring/cricketBoard.css`, 'utf8');
  document.head.append(style);
  try {
    render(<MonoQuickMatch />);
    await screen.findByRole('button', { name: 'Four runs' });
    const grid = document.querySelector('.big5-grid');
    expect(grid.children).toHaveLength(6);
    expect([...grid.children].map((key) => key.textContent)).toEqual(['0', '1', '2', '3', '4', '6']);
    expect(getComputedStyle(grid).gridTemplateColumns.replace(/\s+/g, '')).toBe('repeat(3,minmax(0,1fr))');
  } finally {
    style.remove();
  }
});

beforeEach(() => {
  state.saved = null;
  state.draft = {
    phase: 'scoring', sport: 'cricket', quickMatchId: 3003,
    team1Name: 'Lions', team2Name: 'Tigers', team1Color: '#2563eb', team2Color: '#fbbf24',
    format: { preset: 'custom', overs: 20, players: 11, totalInnings: 2, trackOvers: true, freeHit: true },
    innings: 1, battingTeam: 1, cricketHistory: [],
    scores: { team1: { runs: 0, balls: 0, wickets: 0 }, team2: { runs: 0, balls: 0, wickets: 0 } },
  };
});

it('shows innings 1 pace, overs left and projection from ball one', async () => {
  render(<MonoQuickMatch />);
  await screen.findByRole('button', { name: 'Four runs' });
  const pace = () => screen.getByTestId('innings1-pace');
  expect(pace()).toHaveTextContent('CRR 0.00');
  expect(pace()).toHaveTextContent('20 ov left');
  expect(pace()).toHaveTextContent('Proj —');

  fireEvent.click(screen.getByRole('button', { name: 'Four runs' }));
  expect(pace()).toHaveTextContent('CRR 24.00');
  expect(pace()).toHaveTextContent('19.5 ov left');
  expect(pace()).toHaveTextContent('Proj 480');
});

it('shows ball-count pace when the quick format has no over cap', async () => {
  state.draft.format = { ...state.draft.format, trackOvers: false, overs: null, maxBalls: 100 };
  render(<MonoQuickMatch />);
  await screen.findByRole('button', { name: 'Four runs' });
  const pace = () => screen.getByTestId('innings1-pace');
  expect(pace()).toHaveTextContent('100 balls left');
  expect(pace()).toHaveTextContent('Proj —');

  fireEvent.click(screen.getByRole('button', { name: 'Four runs' }));
  expect(pace()).toHaveTextContent('99 balls left');
  expect(pace()).toHaveTextContent('Proj 400');
});

it('restores picked cricket colours, saves the same score, refreshes, and undoes from the thumb bar', async () => {
  const first = render(<MonoQuickMatch />);
  fireEvent.click(await screen.findByRole('button', { name: 'Four runs' }));
  await waitFor(() => expect(state.saved?.scores.team1.runs).toBe(4));
  const colours = deriveTeamColours('#2563eb', '#fbbf24');
  const board = () => document.querySelector('[data-cricket-board]');
  expect(board().style.getPropertyValue('--team-a-core')).toBe(colours.A.core);
  expect(board().style.getPropertyValue('--team-b-core')).toBe(colours.B.core);
  expect(state.saved).toMatchObject({ team1Color: '#2563eb', team2Color: '#fbbf24' });
  state.draft = state.saved;
  first.unmount();
  render(<MonoQuickMatch />);
  await screen.findByRole('button', { name: 'Four runs' });
  expect(document.querySelector('.mono-scorer-score-value')).toHaveTextContent('4/0');
  expect(board().style.getPropertyValue('--team-a-core')).toBe(colours.A.core);
  expect(screen.getByRole('button', { name: 'Undo last action' })).toHaveTextContent('Back to 0.0');
  fireEvent.click(screen.getByRole('button', { name: 'Undo last action' }));
  await waitFor(() => expect(state.saved.scores.team1.runs).toBe(0));
  expect(screen.getByRole('button', { name: 'Undo last action' })).toBeDisabled();
});

it('keeps over caption, runs, and empty pip slots truthful across over boundaries and wides', async () => {
  let now = 1000;
  const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => {
    now += 200;
    return now;
  });
  try {
    render(<MonoQuickMatch />);
    await screen.findByRole('button', { name: 'Four runs' });

    const tap = (name) => fireEvent.click(screen.getByRole('button', { name }));

    // 2 wides + 2 legal dots: Over 1, 2 runs, 4 filled pips, 4 empty legal slots remaining.
    tap('Extras'); tap('Wide (+1)');
    tap('Extras'); tap('Wide (+1)');
    tap('0 runs');
    tap('0 runs');

    const captionLabel = () => document.querySelector('.ck-over-caption strong');
    const captionRuns = () => document.querySelector('.ck-over-caption small');
    const emptyPips = () => document.querySelectorAll('.mono-over-pip-empty');
    expect(captionLabel()).toHaveTextContent('Over 1');
    expect(captionRuns()).toHaveTextContent('2 runs');
    expect(emptyPips()).toHaveLength(4);

    // Bowl 4 more legal balls to finish Over 1 (total 13 runs in Over 1).
    tap('Four runs');
    tap('1 run');
    tap('Six runs');
    tap('0 runs');

    // Completed Over 1 pips remain visible with "Over 1" (never "Over 2 · 13 runs") and 0 empty slots.
    expect(captionLabel()).toHaveTextContent('Over 1');
    expect(captionRuns()).toHaveTextContent('13 runs');
    expect(emptyPips()).toHaveLength(0);

    // First ball of Over 2 advances the caption to Over 2 with 5 empty slots.
    tap('1 run');
    expect(captionLabel()).toHaveTextContent('Over 2');
    expect(captionRuns()).toHaveTextContent('1 run');
    expect(emptyPips()).toHaveLength(5);
  } finally {
    nowSpy.mockRestore();
  }
});

it('does not bleed innings 1 last ball into the start of innings 2', async () => {
  state.draft = {
    phase: 'scoring', sport: 'cricket', quickMatchId: 3003,
    team1Name: 'Lions', team2Name: 'Tigers', team1Color: '#2563eb', team2Color: '#fbbf24',
    format: { preset: 'T20', overs: 20, players: 11, totalInnings: 2, trackOvers: true, freeHit: true },
    innings: 2, battingTeam: 2,
    cricketHistory: [{ innings: 1, battingTeam: 1, type: 'runs', value: 6 }],
    scores: { team1: { runs: 145, balls: 120, wickets: 6 }, team2: { runs: 0, balls: 0, wickets: 0 } },
  };
  render(<MonoQuickMatch />);
  await screen.findByRole('button', { name: 'Four runs' });
  expect(document.querySelector('.sb-progress')).not.toHaveTextContent('Last ball 6');
  expect(screen.queryByTestId('innings1-pace')).not.toBeInTheDocument();
  const chase = screen.getByTestId('chase-need');
  expect(chase).toHaveTextContent('NEED 146 OFF 120');
  expect(chase).toHaveTextContent('RRR 7.30');
  expect(chase).toHaveTextContent('Target 146');
});
