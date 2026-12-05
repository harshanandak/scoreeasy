import { matchStorageKey } from '../../utils/accountStorage';
import { act } from 'react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { contrastReport, deriveTeamColours } from '../../lib/teamColour';
import { sportIdentity } from '../../lib/sportIdentity';
import { teamColourGroup, teamNameInput } from '../../test/teamColour';

vi.mock('convex/react', () => ({
  useConvex: () => ({ query: async () => null }), useMutation: () => vi.fn(), useQuery: () => undefined }));
vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(), useParams: () => ({ sport: 'basketball' }),
  useLocation: () => ({ pathname: '/basketball/quick', search: '' }),
  useSearchParams: () => [new URLSearchParams('resume=3101'), vi.fn()],
}));
vi.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: false, cloudAuthAvailable: false }) }));
vi.mock('../../hooks/useLiveBroadcast', () => ({ useLiveBroadcast: () => ({ isLive: false, reset: vi.fn(), point: vi.fn(), undo: vi.fn(), finalize: vi.fn() }) }));
const { default: MonoQuickMatch } = await import('./MonoQuickMatch');
const key = 'se_quickmatch_draft_basketball_3101';
const board = () => document.querySelector('[data-goals-board]');
const undo = () => screen.getByRole('button', { name: 'Undo last action' });
const score = name => screen.getByLabelText(`${name} score`);
const choose = name => screen.getByRole('button', { name: `Choose points for ${name}` });
const add = (name, value) => {
  act(() => vi.advanceTimersByTime(200));
  fireEvent.click(choose(name));
  fireEvent.click(screen.getByRole('button', { name: `Add +${value} for ${name}` }));
};
function seed(extra = {}) {
  localStorage.setItem(matchStorageKey(key), JSON.stringify({
    phase: 'scoring', sport: 'basketball', team1Name: 'Hoops', team2Name: 'Dunkers',
    team1Color: '#111111', team2Color: '#facc15', quickMatchId: 3101,
    format: { mode: 'timed', timeLimit: 2400 }, timerElapsed: 12,
    gScore1: 52, gScore2: 49, gScoreHistory: [], lastAction: '', ...extra,
  }));
}
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-23T12:00:00Z'));
  localStorage.clear(); seed();
});
afterEach(() => vi.useRealTimers());

describe('Basketball on the shared goals board', () => {
  it('restores black v yellow, two idle cards, the Kit badge and countdown', () => {
    render(<MonoQuickMatch />);
    const colours = deriveTeamColours('#111111', '#facc15');
    expect(board().style.getPropertyValue('--team-a-core')).toBe(colours.A.core);
    expect(board().style.getPropertyValue('--team-b-core')).toBe(colours.B.core);
    expect(board().style.getPropertyValue('--sport-mark')).toContain('data:image/svg+xml');
    expect(screen.getByText('40 min match · No draws')).toBeInTheDocument();
    for (const name of ['Hoops', 'Dunkers']) {
      const team = screen.getByRole('group', { name: `Score for ${name}` });
      expect(within(team).getAllByRole('button')).toEqual([choose(name)]);
      expect(team.querySelector('.kit-badge')).toBeNull();
    }
    expect(board().querySelector('.sb-top .kit-badge')).toBeInTheDocument();
    expect(screen.getByLabelText('Time remaining')).toHaveTextContent('39:48');
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByLabelText('Time remaining')).toHaveTextContent('39:47');
    expect(undo()).toBeDisabled();
  });

  it('opens only the selected panel and exits without scoring on cancel or Escape', () => {
    render(<MonoQuickMatch />);
    fireEvent.click(choose('Hoops'));
    const picker = screen.getByRole('group', { name: 'Points for Hoops' });
    expect(within(picker).getAllByRole('button').map(button => button.textContent)).toEqual(['1', '2', '3']);
    expect(screen.getByRole('heading', { name: /Hoops/ })).toHaveFocus();
    expect(choose('Dunkers')).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel points for Hoops' }));
    expect(choose('Hoops')).toHaveFocus();
    fireEvent.click(choose('Dunkers'));
    fireEvent.keyDown(screen.getByRole('heading', { name: /Dunkers/ }), { key: 'Escape' });
    expect(choose('Dunkers')).toHaveFocus();
    expect(score('Hoops')).toHaveTextContent('52');
    expect(score('Dunkers')).toHaveTextContent('49');
    expect(undo()).toBeDisabled();
  });

  it.each([1, 2, 3])('scores +%i on either team, bumps only its numeral and undoes the exact value', value => {
    render(<MonoQuickMatch />);
    for (const [name, initial] of [['Hoops', 52], ['Dunkers', 49]]) {
      add(name, value);
      expect(score(name)).toHaveTextContent(String(initial + value));
      const totals = name === 'Hoops' ? `${52 + value}–49` : `52–${49 + value}`;
      expect(screen.getByLabelText('Last action')).toHaveTextContent(`${name} +${value} · ${totals}`);
      expect(score(name)).toHaveClass('tgb-moment');
      expect(document.querySelectorAll('.tgb-moment')).toHaveLength(1);
      expect(undo()).toHaveTextContent('back to 52–49');
      fireEvent.click(undo());
      expect(score(name)).toHaveTextContent(String(initial));
      expect(document.querySelector('.tgb-moment')).toBeNull();
      expect(undo()).toBeDisabled();
    }
  });

  it('restarts consecutive score bumps without replacing the focused action', () => {
    render(<MonoQuickMatch />);
    choose('Hoops').focus(); add('Hoops', 3);
    const first = score('Hoops');
    add('Hoops', 3);
    expect(score('Hoops')).not.toBe(first);
    expect(score('Hoops')).toHaveClass('tgb-moment');
    expect(score('Hoops')).toHaveTextContent('58');
    expect(choose('Hoops')).toHaveFocus();
  });

  it('restores the real saved +3 draft, then corrects and undoes through both history entries', () => {
    const mounted = render(<MonoQuickMatch />);
    add('Hoops', 3);
    expect(JSON.parse(localStorage.getItem(matchStorageKey(key)))).toMatchObject({
      gScore1: 55, gScore2: 49, gScoreHistory: [{ team: 1, value: 3 }],
      team1Color: '#111111', team2Color: '#facc15',
    });
    mounted.unmount(); render(<MonoQuickMatch />);
    expect(score('Hoops')).toHaveTextContent('55');
    expect(screen.getByLabelText('Last action')).toHaveTextContent('Hoops +3 · 55–49');
    fireEvent.click(screen.getByRole('button', { name: 'Match options' }));
    fireEvent.click(screen.getByRole('button', { name: 'Swap sides' }));
    expect([...board().querySelectorAll('.tgb-team')].map(e => e.dataset.team)).toEqual(['b', 'a']);
    fireEvent.click(screen.getByRole('button', { name: 'Match options' }));
    fireEvent.click(screen.getByRole('button', { name: 'Subtract one from Hoops' }));
    expect(score('Hoops')).toHaveTextContent('54');
    expect(document.querySelector('.tgb-moment')).toBeNull();
    expect(undo()).toHaveTextContent('back to 49–55');
    fireEvent.click(undo()); expect(score('Hoops')).toHaveTextContent('55');
    fireEvent.click(undo()); expect(score('Hoops')).toHaveTextContent('52');
    expect(JSON.parse(localStorage.getItem(matchStorageKey(key))).gScoreHistory).toEqual([]);
  });

  it('walks +3, other-team +2 and Undo in order', () => {
    render(<MonoQuickMatch />);
    add('Hoops', 3); add('Dunkers', 2);
    expect(screen.getByLabelText('Last action')).toHaveTextContent('Dunkers +2 · 55–51');
    expect(undo()).toHaveTextContent('back to 55–49');
    fireEvent.click(undo()); expect(score('Dunkers')).toHaveTextContent('49');
    fireEvent.click(undo()); expect(score('Hoops')).toHaveTextContent('52');
  });

  it('expires, restores the stopped clock, preserves Undo and finishes with the existing winner', async () => {
    seed({ timerElapsed: 2399, gScoreHistory: [{ team: 1, value: 3 }] });
    const mounted = render(<MonoQuickMatch />);
    expect(screen.getByLabelText('Time remaining')).toHaveTextContent('0:01');
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByLabelText('Time remaining')).toHaveTextContent("Time's up!");
    mounted.unmount(); render(<MonoQuickMatch />);
    expect(screen.getByLabelText('Time remaining')).toHaveTextContent("Time's up!");
    fireEvent.click(screen.getByRole('button', { name: 'Keep scoring' }));
    for (const name of ['Hoops', 'Dunkers']) expect(choose(name)).toBeDisabled();
    expect(undo()).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'End match' })));
    expect(screen.getByTestId('winner-card')).toHaveTextContent('Hoops');
    expect(localStorage.getItem(matchStorageKey(key))).toBeNull();
  });

  it('truthfully leaves a level time-up score open for a decider and reopens it on Undo', () => {
    seed({ timerElapsed: 2400, gScore1: 49, gScore2: 49 });
    render(<MonoQuickMatch />);
    expect(screen.getByLabelText('Time remaining')).toHaveTextContent("Time's up!");
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Deciding score needed')).toBeInTheDocument();
    for (const name of ['Hoops', 'Dunkers']) expect(choose(name)).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    expect(screen.getByRole('dialog')).toHaveTextContent(/abandoned.*no result/i);
    fireEvent.click(screen.getByRole('button', { name: 'Keep scoring' }));
    expect(screen.queryByTestId('winner-card')).toBeNull();
    add('Dunkers', 2);
    expect(score('Dunkers')).toHaveTextContent('51');
    fireEvent.click(screen.getByRole('button', { name: 'Keep scoring' }));
    for (const name of ['Hoops', 'Dunkers']) expect(choose(name)).toBeDisabled();
    fireEvent.click(undo());
    expect(score('Dunkers')).toHaveTextContent('49');
    expect(choose('Hoops')).toBeEnabled();
    expect(document.querySelector('.tgb-moment')).toBeNull();
  });

  it('cancels Finish without losing the score, then undoes a +3 after time up', () => {
    seed({ timerElapsed: 2400, gScore1: 55, gScoreHistory: [{ team: 1, value: 3 }] });
    render(<MonoQuickMatch />);
    fireEvent.click(screen.getByRole('button', { name: 'Keep scoring' }));
    expect(score('Hoops')).toHaveTextContent('55');
    fireEvent.click(undo()); expect(score('Hoops')).toHaveTextContent('52');
  });

  it('carries quick-setup colours into the board and stored draft', () => {
    localStorage.removeItem(matchStorageKey(key)); render(<MonoQuickMatch />);
    fireEvent.click(within(teamColourGroup('A')).getByRole('button', { name: 'Black' }));
    fireEvent.click(within(teamColourGroup('B')).getByRole('button', { name: 'Yellow' }));
    fireEvent.change(teamNameInput('A'), { target: { value: 'Hoops' } });
    fireEvent.change(teamNameInput('B'), { target: { value: 'Dunkers' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start basketball' }));
    const savedKey = Object.keys(localStorage).find(storedKey => storedKey.startsWith(matchStorageKey('se_quickmatch_draft_basketball_')));
    const saved = JSON.parse(localStorage.getItem(matchStorageKey(savedKey)));
    expect(saved.quickMatchId).toBeDefined();
    const colours = deriveTeamColours(saved.team1Color, saved.team2Color);
    expect(board().style.getPropertyValue('--team-a-core')).toBe(colours.A.core);
    expect(board().style.getPropertyValue('--team-b-core')).toBe(colours.B.core);
  });

  it.each([['#111111', '#facc15'], ['#f97316', '#2563eb'], ['#ffffff', '#ffffff']])('gates labels with mark overlays (%s / %s)', (a, b) => {
    for (const [label, ratio, minimum] of contrastReport({ ...deriveTeamColours(a, b), sport: sportIdentity('basketball') })) {
      expect(ratio, label).toBeGreaterThanOrEqual(minimum);
    }
  });
});
