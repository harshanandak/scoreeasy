import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { applyRaid, startHalf, startRaid, timeUp } from '../../utils/kabaddiEngine';
import { createKabaddiMatch } from '../../utils/kabaddiQuickMatch';
import { resolveKabaddiRules } from '../../utils/kabaddiRules';
import { clearData, listDataKeys, loadData, loadQuickMatch, saveData, saveQuickMatch } from '../../utils/storage';
import { loadQuickMatchDrafts } from '../../utils/appEntry';
import { beginLiveRaid, createBoardMatch, landRaid, markDefender } from '../../utils/kabaddiBoardModel';

const ctx = vi.hoisted(() => ({ search: '' }));
vi.mock('convex/react', () => ({ useMutation: () => vi.fn(), useQuery: () => undefined, useConvex: () => ({ query: async () => null }) }));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn(), useParams: () => ({ sport: 'kabaddi' }), useLocation: () => ({ pathname: '/kabaddi/quick', search: ctx.search }), useSearchParams: () => [new URLSearchParams(ctx.search), vi.fn()] }));
vi.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: false, cloudAuthAvailable: false }) }));
vi.mock('../../hooks/useLiveBroadcast', () => ({ useLiveBroadcast: () => ({ point: vi.fn(), undo: vi.fn(), finalize: vi.fn(), reset: vi.fn() }) }));
const { default: MonoQuickMatch } = await import('./MonoQuickMatch');

const ID = 'review-game';
const KEY = `se_quickmatch_draft_kabaddi_${ID}`;
const OLD_BACKUP = `${KEY}_before_kabaddi_v2`;
const BACKUP = `se_kabaddi_backup_kabaddi_${ID}_before_kabaddi_v2`;
const HALF_MS = 60000;
const names = ['Royals', 'Strikers'];
const finish = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
  fireEvent.click(screen.getByRole('button', { name: 'End match' }));
};
const store = (match) => {
  const draft = { phase: 'scoring', sport: 'kabaddi', quickMatchId: ID, team1Name: names[0], team2Name: names[1], format: { kabaddiRules: match.state.rules }, kabaddi: match };
  expect(saveData(KEY, draft)).toBe(true);
  ctx.search = `?resume=${ID}`;
  return draft;
};
const secondHalf = () => {
  const rules = resolveKabaddiRules('custom', { ...resolveKabaddiRules('standard'), end: { kind: 'timed', halves: 2, halfMs: HALF_MS, intervalMs: 0 } });
  const match = createKabaddiMatch({ format: { kabaddiRules: rules }, names });
  let state = startHalf(match.state, { atMs: Date.now() - HALF_MS });
  state = applyRaid(state, { id: 'first-half-point', type: 'touch', count: 1, atMs: Date.now() - HALF_MS });
  return { ...match, state: startHalf(timeUp(state), { atMs: Date.now() }) };
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-09T12:00:00Z'));
  listDataKeys().forEach(clearData);
  ctx.search = '';
});
afterEach(() => vi.useRealTimers());

describe('kabaddi scorer review regressions with durable storage', () => {
  it('retains a target-winning raid across reload before Finish', () => {
    const rules = resolveKabaddiRules('custom', { ...resolveKabaddiRules('quick'), end: { kind: 'target', points: 1 } });
    store(createKabaddiMatch({ format: { kabaddiRules: rules }, names }));
    const first = render(<MonoQuickMatch />);
    fireEvent.click(within(screen.getByRole('group', { name: 'Quick touch count' })).getByRole('button', { name: '+1' }));
    expect(loadData(KEY).kabaddi.state.phase).toBe('finishReview');
    expect(loadData(KEY).gScore1).toBe(1);
    first.unmount(); render(<MonoQuickMatch />);
    expect(loadData(KEY).kabaddi.state.phase).toBe('finishReview');
    finish();
    expect(loadQuickMatch(ID)).toMatchObject({ score1: 1, score2: 0, winner: 'Royals', resultType: 'decided' });
  });

  it.each([false, true])('records Finish directly at zero as decided, refresh=%s', (refresh) => {
    store(secondHalf());
    let mounted = render(<MonoQuickMatch />);
    act(() => vi.advanceTimersByTime(HALF_MS));
    if (refresh) {
      mounted.unmount();
      mounted = render(<MonoQuickMatch />);
    }
    finish();
    expect(loadQuickMatch(ID)).toMatchObject({ resultType: 'decided', winner: 'Royals', score1: 1, score2: 0, kabaddi: { state: { phase: 'finished' } } });
  });

  it('keeps direct Finish with time left abandoned', () => {
    store(secondHalf());
    render(<MonoQuickMatch />);
    act(() => vi.advanceTimersByTime(HALF_MS - 1000));
    finish();
    expect(loadQuickMatch(ID)).toMatchObject({ resultType: 'abandoned', winner: null, score1: 1, score2: 0 });
  });

  it('preserves "All out" in the Last raid slot after refresh (#305)', () => {
    const at0 = Date.now();
    let m = createBoardMatch({ halfMs: 1200000, names });
    m = { ...m, state: startHalf(m.state, { atMs: at0 }) };
    const tap = (match, slots) => slots.reduce((acc, slot) => markDefender(acc, slot, 'touched'), match);
    m = landRaid(tap(beginLiveRaid(m, { atMs: at0 + 1000 }), ['B1', 'B2', 'B3', 'B4']), 'safe', { atMs: at0 + 8000 });
    m = landRaid(beginLiveRaid(m, { atMs: at0 + 9000 }), 'safe', { atMs: at0 + 12000 }); // Strikers raid, empty
    m = beginLiveRaid(m, { atMs: at0 + 13000 });
    m = landRaid(tap(m, ['B5', 'B6', 'B7']), 'safe', { atMs: at0 + 16000 });
    expect(m.state.events.at(-1).effects.allOut).toEqual([1]);
    store(m);
    const first = render(<MonoQuickMatch />);
    first.unmount(); // refresh: ephemeral moment state is gone, only the record remains
    render(<MonoQuickMatch />);
    const slot = document.querySelector('.kl-lastraid');
    expect(slot).not.toBeNull();
    expect(slot.querySelector('b').textContent).toBe('All out');
  });

  it('keeps an unresolved active raid at zero on the existing abandoned path', () => {
    const match = secondHalf();
    match.state = startRaid(match.state, { id: 'pending-raid', atMs: Date.now() });
    store(match);
    render(<MonoQuickMatch />);
    act(() => vi.advanceTimersByTime(HALF_MS));
    finish();
    expect(loadQuickMatch(ID)).toMatchObject({ resultType: 'abandoned', winner: null, kabaddi: { state: { activeRaid: { id: 'pending-raid' } } } });
  });

  it('records early Call full time as abandoned with no winner, even after refresh', () => {
    store(secondHalf());
    let mounted = render(<MonoQuickMatch />);
    fireEvent.click(screen.getByRole('button', { name: 'Match options' }));
    fireEvent.click(screen.getByRole('button', { name: 'Call full time' }));
    mounted.unmount();
    mounted = render(<MonoQuickMatch />);
    finish();
    expect(loadQuickMatch(ID)).toMatchObject({ resultType: 'abandoned', winner: null, score1: 1, score2: 0 });
  });

  it('records Call full time after the configured half expires as decided', () => {
    store(secondHalf());
    render(<MonoQuickMatch />);
    act(() => vi.advanceTimersByTime(HALF_MS));
    fireEvent.click(screen.getByRole('button', { name: 'Match options' }));
    fireEvent.click(screen.getByRole('button', { name: 'Call full time' }));
    finish();
    expect(loadQuickMatch(ID)).toMatchObject({ resultType: 'decided', winner: 'Royals', score1: 1, score2: 0 });
  });

  it('keeps the migration original outside draft discovery after finish and bare-route reopen', async () => {
    const legacy = await import('../../utils/kabaddiLegacyEngine');
    const original = store({ state: legacy.startHalf(legacy.createKabaddiState({ names })) });
    let mounted = render(<MonoQuickMatch />);
    const backupKey = listDataKeys().find(key => key !== KEY && key.includes('before_kabaddi_v2'));
    expect(loadData(backupKey)).toEqual(original);
    finish();
    mounted.unmount();
    ctx.search = '';
    mounted = render(<MonoQuickMatch />);
    expect(loadData(backupKey)).toEqual(original);
    expect(backupKey).toBe(BACKUP);
    expect(loadQuickMatchDrafts().filter(draft => draft.sport === 'kabaddi')).toEqual([]);
  });

  it('relocates an already-written old-prefix backup before completed-match hydration', async () => {
    const legacy = await import('../../utils/kabaddiLegacyEngine');
    const original = { phase: 'scoring', sport: 'kabaddi', quickMatchId: ID, team1Name: names[0], team2Name: names[1], kabaddi: { state: legacy.startHalf(legacy.createKabaddiState({ names })) } };
    saveData(OLD_BACKUP, original);
    saveQuickMatch({ id: ID, sport: 'kabaddi', status: 'completed', resultType: 'abandoned', winner: null, team1: names[0], team2: names[1], score1: 0, score2: 0 });
    render(<MonoQuickMatch />);
    expect(loadData(BACKUP)).toEqual(original);
    expect(loadData(OLD_BACKUP)).toBeNull();
    expect(loadQuickMatchDrafts().filter(draft => draft.sport === 'kabaddi')).toEqual([]);
  });

  it('reopens a completed legacy goals-format result without changing its stored outcome', () => {
    saveQuickMatch({ id: ID, sport: 'kabaddi', status: 'completed', team1: names[0], team2: names[1], score1: 23, score2: 17, winner: names[0], format: { mode: 'free' } });
    const original = loadQuickMatch(ID);
    ctx.search = `?result=${ID}`;
    render(<MonoQuickMatch />);
    const result = screen.getByRole('region', { name: 'Match result' });
    expect(within(result).getByText('Royals won. Won by 6 points. Royals 23, Strikers 17.')).toBeInTheDocument();
    expect(within(result).getByRole('heading', { name: 'Winner: Royals' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Quick touch count' })).toBeNull();
    expect(loadQuickMatch(ID)).toEqual(original);
    expect(loadQuickMatchDrafts().filter(draft => draft.sport === 'kabaddi')).toEqual([]);
  });
});
