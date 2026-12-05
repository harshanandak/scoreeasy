import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { createKabaddiMatch } from '../../utils/kabaddiQuickMatch';
import { resolveKabaddiRules } from '../../utils/kabaddiRules';

const ctx = vi.hoisted(() => ({ draft: null, fail: false, failBackup: false, backups: {}, writes: [], results: [], point: vi.fn() }));
vi.mock('convex/react', () => ({ useMutation: () => vi.fn(), useQuery: () => undefined, useConvex: () => ({ query: async () => null }) }));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn(), useParams: () => ({ sport: 'kabaddi' }), useLocation: () => ({ pathname: '/kabaddi/quick', search: '' }), useSearchParams: () => [new URLSearchParams(''), vi.fn()] }));
vi.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: false, cloudAuthAvailable: false }) }));
vi.mock('../../hooks/useLiveBroadcast', () => ({ useLiveBroadcast: () => ({ point: ctx.point, undo: vi.fn(), finalize: vi.fn(), reset: vi.fn() }) }));
vi.mock('../../utils/storage', () => ({
  listDataKeys: () => [], loadQuickMatch: () => null, saveQuickMatch: data => { if (ctx.fail) return false; ctx.results.push(data); return true; }, clearData: () => true, isStaleQuickMatchDraft: () => false,
  loadData: (key, fallback) => key.includes('_before_') ? ctx.backups[key] || fallback : key.startsWith('se_quickmatch_draft_kabaddi') ? ctx.draft : fallback,
  saveData: (key, data) => {
    if (ctx.fail || (ctx.failBackup && key.includes('_before_'))) return false;
    ctx.writes.push({ key, data: structuredClone(data) });
    if (key.includes('_before_')) ctx.backups[key] = structuredClone(data);
    else if (key.startsWith('se_quickmatch_draft_kabaddi')) ctx.draft = data;
    return true;
  },
}));
const { default: MonoQuickMatch } = await import('./MonoQuickMatch');

beforeEach(() => {
  vi.useFakeTimers(); ctx.point.mockClear(); ctx.fail = false; ctx.failBackup = false; ctx.backups = {}; ctx.writes = []; ctx.results = [];
  const format = { kabaddiRules: resolveKabaddiRules('quick') };
  ctx.draft = { phase: 'scoring', sport: 'kabaddi', quickMatchId: 'raid-game', team1Name: 'Royals', team2Name: 'Strikers', format,
    kabaddi: createKabaddiMatch({ format, names: ['Royals', 'Strikers'], colours: [undefined, undefined] }) };
});
afterEach(() => vi.useRealTimers());
const ready = () => screen.getByRole('group', { name: 'Quick touch count' });
const tap = (name) => fireEvent.click(screen.getByRole('button', { name }));
const saved = () => ctx.draft.kabaddi.state;
const lastWord = () => document.querySelector('.kl-lastraid b').textContent;
const raids = () => saved().events.filter((e) => e.type === 'raid');

describe('kabaddi raid route', () => {
  it('keeps a failed early Finish local instead of publishing abandonment', () => {
    render(<MonoQuickMatch />); ctx.fail = true;
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    fireEvent.click(screen.getByRole('button', { name: 'End match' }));
    expect(ready()).toBeInTheDocument();
    expect(ctx.point).not.toHaveBeenCalled();
  });

  it('uses the shared abandoned outcome after an early raid-game finish', () => {
    render(<MonoQuickMatch />);
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    fireEvent.click(screen.getByRole('button', { name: 'End match' }));
    expect(ctx.results).toHaveLength(1);
    expect(ctx.results[0]).toMatchObject({ resultType: 'abandoned', winner: null });
  });

  it('retains the complete original v1 record before replacing the saved draft', async () => {
    const legacy = await import('../../utils/kabaddiLegacyEngine');
    ctx.draft.kabaddi = { state: legacy.startHalf(legacy.createKabaddiState()) };
    const original = structuredClone(ctx.draft);
    render(<MonoQuickMatch />);
    expect(ctx.writes[0].key).toMatch(/_before_kabaddi_v2$/);
    expect(ctx.writes[0].data).toEqual(original);
    expect(Object.values(ctx.backups)).toEqual([original]);
    expect(ctx.writes.find(write => !write.key.includes('_before_')).data.kabaddi.state.version).toBe(2);
    expect(ctx.draft.kabaddi.state.version).toBe(2);
  });

  it('keeps the original v1 record untouched when its backup cannot be saved', async () => {
    const legacy = await import('../../utils/kabaddiLegacyEngine');
    ctx.draft.kabaddi = { state: legacy.startHalf(legacy.createKabaddiState()) };
    const original = structuredClone(ctx.draft);
    ctx.failBackup = true;
    render(<MonoQuickMatch />);
    expect(ctx.draft).toEqual(original);
    expect(ctx.writes).toEqual([]);
    expect(screen.queryByRole('group', { name: 'Quick touch count' })).toBeNull();
  });


  it('is always ready: no Raid by gate, no numbered player tokens, and a one-tap Quick score', () => {
    render(<MonoQuickMatch />);
    expect(screen.queryByRole('button', { name: /Raid by/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Player 1' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Royals raid' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Bonus +1' })).toBeNull();
    expect(screen.queryByText(/second clock/)).toBeNull();
    tap('+1');
    expect(screen.getByLabelText('Royals score')).toHaveTextContent('1');
    expect(saved().mat.map(m => m.length)).toEqual([5, 5]);
    expect(raids()).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'Strikers raid' })).toBeInTheDocument();
    expect(lastWord()).toBe('Back safe');
  });

  it('scores +2 in one tap and opens 3+ inline without scoring', () => {
    render(<MonoQuickMatch />);
    const counts = ready();
    expect(counts).toHaveAttribute('aria-describedby', screen.getByText('Touches · back safe').id);
    const more = within(counts).getByRole('button', { name: '3+' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(more);
    expect(within(counts).getByRole('button', { name: /1 \/ 2/ })).toHaveAttribute('aria-expanded', 'true');
    expect(within(counts).getAllByRole('button').map(b => b.textContent)).toEqual(['+3', '+4', '+5', '1 / 2']);
    expect(screen.getByLabelText('Royals score')).toHaveTextContent('0');
    expect(raids()).toHaveLength(0);
    fireEvent.click(within(counts).getByRole('button', { name: '+4' }));
    expect(screen.getByLabelText('Royals score')).toHaveTextContent('4');
    expect(within(ready()).getByRole('button', { name: '3+' })).toHaveAttribute('aria-expanded', 'false');
    tap('+2');
    expect(screen.getByLabelText('Strikers score')).toHaveTextContent('2');
  });

  it.each([['Empty raid', 'Empty raid', [0, 0]], ['Tackled', 'Tackled', [0, 1]], ['Raider out', 'Raider out', [0, 1]]])(
    'ends the raid in one tap: %s', (name, word, score) => {
      const format = { kabaddiRules: resolveKabaddiRules('standard') };
      ctx.draft.format = format;
      ctx.draft.kabaddi = createKabaddiMatch({ format, names: ['Royals', 'Strikers'] });
      render(<MonoQuickMatch />);
      tap(name);
      expect(screen.getByLabelText('Royals score')).toHaveTextContent(String(score[0]));
      expect(screen.getByLabelText('Strikers score')).toHaveTextContent(String(score[1]));
      expect(raids()).toHaveLength(1);
      expect(lastWord()).toBe(word);
    });

  it('Bonus +1 is a toggle that resets after a raid records and rides on the next outcome', () => {
    const format = { kabaddiRules: resolveKabaddiRules('standard') };
    ctx.draft.format = format;
    ctx.draft.kabaddi = createKabaddiMatch({ format, names: ['Royals', 'Strikers'] });
    render(<MonoQuickMatch />);
    const bonus = screen.getByRole('button', { name: 'Bonus +1' });
    expect(bonus).toBeEnabled();
    fireEvent.click(bonus);
    expect(bonus).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(bonus);
    expect(bonus).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(bonus);
    tap('+1');
    expect(screen.getByLabelText('Royals score')).toHaveTextContent('2');
    expect(screen.getByRole('button', { name: 'Bonus +1' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Bonus +1' }));
    tap('Empty raid');
    expect(screen.getByLabelText('Strikers score')).toHaveTextContent('1');
    expect(lastWord()).toBe('Bonus only');
  });

  it('Bonus +1 is off when the defenders started the raid below six', () => {
    const format = { kabaddiRules: resolveKabaddiRules('standard') };
    ctx.draft.format = format;
    ctx.draft.kabaddi = createKabaddiMatch({ format, names: ['Royals', 'Strikers'] });
    render(<MonoQuickMatch />);
    tap('+2');
    expect(screen.getByRole('button', { name: 'Bonus +1' })).toBeEnabled();
    tap('Empty raid');
    expect(saved().mat[1]).toHaveLength(5);
    expect(screen.getByRole('button', { name: 'Bonus +1' })).toBeDisabled();
  });

  it('shows Do or die and ends an empty do-or-die raid with the raider out', () => {
    const format = { kabaddiRules: resolveKabaddiRules('standard') };
    ctx.draft.format = format;
    ctx.draft.kabaddi = createKabaddiMatch({ format, names: ['Royals', 'Strikers'] });
    render(<MonoQuickMatch />);
    for (let i = 0; i < 4; i += 1) tap('Empty raid');
    expect(screen.getByText(/Do or die · Royals/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Empty raid' })).toHaveAttribute('title', expect.stringContaining('Do or die: raider out'));
    tap('Empty raid');
    expect(screen.getByLabelText('Strikers score')).toHaveTextContent('1');
    expect(lastWord()).toBe('Do or die lost');
  });

  it('survives a refresh and keeps the next raid ready on Step 1', () => {
    let mounted = render(<MonoQuickMatch />);
    tap('+2');
    mounted.unmount(); mounted = render(<MonoQuickMatch />);
    expect(screen.getByLabelText('Royals score')).toHaveTextContent('2');
    expect(screen.getByRole('heading', { name: 'Strikers raid' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Name the defenders' })).toBeNull();
  });

  it('refuses to acknowledge a tap when storage is full', () => {
    render(<MonoQuickMatch />); ctx.fail = true;
    tap('+1');
    expect(screen.getByLabelText('Royals score')).toHaveTextContent('0');
    expect(screen.getByText(/last tap was not accepted/)).toBeInTheDocument();
  });

  it('Undo takes back the recorded raid and keeps the clock journal in order', () => {
    const format = { kabaddiRules: resolveKabaddiRules('standard') };
    ctx.draft.format = format;
    ctx.draft.kabaddi = createKabaddiMatch({ format, names: ['Royals', 'Strikers'] });
    render(<MonoQuickMatch />);
    expect(screen.getByRole('button', { name: 'Undo last action' })).toBeDisabled();
    tap('+2');
    const undo = screen.getByRole('button', { name: 'Undo last action' });
    expect(undo).toHaveAccessibleDescription('Raid 1 · back to 0–0');
    fireEvent.click(undo);
    expect(screen.getByLabelText('Royals score')).toHaveTextContent('0');
    expect(saved().mat.map(m => m.length)).toEqual([7, 7]);
    expect(saved().activeRaid).toBeNull();
    expect(screen.getByRole('heading', { name: 'Royals raid' })).toBeInTheDocument();
    expect(lastWord()).toBe('None yet');
  });

  it('keeps the bar to Undo, Last raid and More, with More opening the match options', () => {
    render(<MonoQuickMatch />);
    expect(screen.getByText('Last raid')).toBeInTheDocument();
    expect(screen.getByText('None yet')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Match options' }));
    expect(screen.getByRole('dialog', { name: 'Match options' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Discard match' })).toBeInTheDocument();
  });
});

describe('kabaddi Step 2: name the defenders (named roster only)', () => {
  const named = (rules = 'standard', rosters = [[], ['Maya', 'Asha', 'Ria']]) => {
    const format = { kabaddiRules: resolveKabaddiRules(rules) };
    ctx.draft.format = format;
    ctx.draft.kabaddi = createKabaddiMatch({ format, names: ['Royals', 'Strikers'], rosters });
  };
  const step2 = () => screen.queryByRole('region', { name: 'Name the defenders' });

  it('stays on Step 1 when the defending team has no roster', () => {
    named('standard', [['A', 'B'], []]);
    render(<MonoQuickMatch />);
    tap('+2');
    expect(step2()).toBeNull();
    expect(screen.getByRole('heading', { name: 'Strikers raid' })).toBeInTheDocument();
    expect(screen.getByLabelText('Royals score')).toHaveTextContent('2');
  });

  it('opens after a back-safe raid with the recorded outcome, the award and no Skip', () => {
    named();
    render(<MonoQuickMatch />);
    tap('+2');
    const card = within(step2());
    expect(card.getByText('Recorded')).toBeInTheDocument();
    expect(card.getByRole('heading', { name: 'Back safe' })).toBeInTheDocument();
    expect(card.getByText('Royals +2')).toBeInTheDocument();
    expect(card.getByText('Strikers on the mat')).toBeInTheDocument();
    expect(card.getByRole('button', { name: 'Touched' })).toHaveAttribute('aria-pressed', 'true');
    expect(card.getByRole('button', { name: 'Stepped out' })).toBeInTheDocument();
    expect(card.getByText('0 of 2 touches named')).toBeInTheDocument();
    expect(card.queryByRole('button', { name: /skip/i })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Quick touch count' })).toBeNull();
    expect(screen.getByLabelText('Royals score')).toHaveTextContent('2');
    expect(raids()).toHaveLength(1);
  });

  it('never opens after Tackled, Raider out or Empty raid', () => {
    named();
    render(<MonoQuickMatch />);
    tap('Tackled');
    expect(step2()).toBeNull();
  });

  it('names the touched defenders through the saved raid without changing the score', () => {
    named();
    render(<MonoQuickMatch />);
    tap('+2');
    const card = within(step2());
    fireEvent.click(card.getByRole('button', { name: 'Ria' }));
    expect(card.getByText('1 of 2 touches named')).toBeInTheDocument();
    fireEvent.click(card.getByRole('button', { name: 'Asha' }));
    expect(within(step2()).getByText('2 of 2 touches named')).toBeInTheDocument();
    expect(screen.getByLabelText('Royals score')).toHaveTextContent('2');
    const live = raids().filter(r => !saved().events.some(e => e.type === 'undo' && e.targetId === r.id));
    expect(live).toHaveLength(1);
    expect(live[0].input.outsInOrder).toEqual(['B3', 'B2']);
    expect(saved().mat[1]).not.toContain('B2');
    expect(saved().mat[1]).not.toContain('B3');
    expect(saved().mat[1]).toContain('B1');
  });

  it('keeps the raid when Done dismisses the card, and when the page reloads mid-card', () => {
    named();
    let mounted = render(<MonoQuickMatch />);
    tap('+1');
    mounted.unmount(); mounted = render(<MonoQuickMatch />);
    expect(step2()).toBeNull();
    expect(screen.getByLabelText('Royals score')).toHaveTextContent('1');
    tap('+1');
    tap('+1');
    expect(step2()).not.toBeNull();
    fireEvent.click(within(step2()).getByRole('button', { name: 'Done' }));
    expect(step2()).toBeNull();
    expect(screen.getByLabelText('Strikers score')).toHaveTextContent('1');
    expect(raids()).toHaveLength(3);
  });

  it('records a stepped-out defender with the same points', () => {
    named();
    render(<MonoQuickMatch />);
    tap('+1');
    fireEvent.click(within(step2()).getByRole('button', { name: 'Stepped out' }));
    fireEvent.click(within(step2()).getByRole('button', { name: 'Maya' }));
    expect(screen.getByLabelText('Royals score')).toHaveTextContent('1');
    const live = raids().filter(r => !saved().events.some(e => e.type === 'undo' && e.targetId === r.id));
    expect(live[0].input.dismissals).toEqual([{ team: 1, slotId: 'B1', category: 'defenderOut' }]);
    expect(within(step2()).getByRole('button', { name: 'Maya, stepped out of the court' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('un-naming goes back to the counted raid', () => {
    named();
    render(<MonoQuickMatch />);
    tap('+1');
    fireEvent.click(within(step2()).getByRole('button', { name: 'Asha' }));
    const first = raids().filter(r => !saved().events.some(e => e.type === 'undo' && e.targetId === r.id));
    expect(first[0].input.outsInOrder).toEqual(['B2']);
    fireEvent.click(within(step2()).getByRole('button', { name: 'Asha, touched' }));
    const after = raids().filter(r => !saved().events.some(e => e.type === 'undo' && e.targetId === r.id));
    expect(after[0].input.outsInOrder).toBeUndefined();
    expect(within(step2()).getByText('0 of 1 touch named')).toBeInTheDocument();
    expect(screen.getByLabelText('Royals score')).toHaveTextContent('1');
  });

  it('Undo during Step 2 takes back the recorded raid cleanly', () => {
    named();
    render(<MonoQuickMatch />);
    tap('+2');
    fireEvent.click(within(step2()).getByRole('button', { name: 'Asha' }));
    fireEvent.click(screen.getByRole('button', { name: 'Undo last action' }));
    expect(step2()).toBeNull();
    expect(screen.getByLabelText('Royals score')).toHaveTextContent('0');
    expect(saved().mat.map(m => m.length)).toEqual([7, 7]);
    expect(screen.getByRole('heading', { name: 'Royals raid' })).toBeInTheDocument();
  });

  it('hides Stepped out when the boundary rule is none', () => {
    const rules = resolveKabaddiRules('custom', { ...resolveKabaddiRules('quick'), boundary: 'none' });
    const format = { kabaddiRules: rules };
    ctx.draft.format = format;
    ctx.draft.kabaddi = createKabaddiMatch({ format, names: ['Royals', 'Strikers'], rosters: [[], ['Maya', 'Asha']] });
    render(<MonoQuickMatch />);
    tap('+1');
    expect(within(step2()).getByRole('button', { name: 'Touched' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Stepped out' })).toBeNull();
  });
});
