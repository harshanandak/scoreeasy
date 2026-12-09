import { render, screen, within, cleanup } from '@testing-library/react';
import { afterEach, describe, it, expect } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { deriveTeamColours } from '../../../lib/teamColour';
import KitLiveRow from './KitLiveRow';

afterEach(cleanup);

const NOW = 100000;
const base = {
  token: 'TOK1',
  sport: 'volleyball',
  scorecardKind: 'volleyball',
  pointsA: 18,
  pointsB: 16,
  setsA: 1,
  setsB: 1,
  periodLabel: 'Set 3',
  lastEventAt: NOW - 12000,
  teamA: { name: 'Reds', color: '#ff0000' },
  teamB: { name: 'Blues', color: '#0000ff' },
};

function renderRow(item = base, now = NOW) {
  return render(<MemoryRouter><KitLiveRow item={item} now={now} /></MemoryRouter>);
}

describe('KitLiveRow', () => {
  it('renders the badge, team colour dots, score column, shared status pill and detail line', () => {
    renderRow();
    const row = screen.getByRole('link', { name: 'Watch live: Reds versus Blues, Reds 1 set 18, Blues 1 set 16' });
    expect(row).toHaveClass('kit-live-row');
    expect(row).toHaveAttribute('href', '/live/TOK1');
    expect(row.querySelector('.kit-badge')).toBeInTheDocument();
    expect(row.querySelectorAll('.kit-live-team-dot')).toHaveLength(2);
    expect(row.querySelector('.kit-live-teams')).toBeInTheDocument();
    expect(row.querySelectorAll('.kit-live-score')).toHaveLength(2);
    expect(within(row).getByText('18')).toBeInTheDocument();
    expect(within(row).getByText('16')).toBeInTheDocument();
    expect(within(row).getByText('Live')).toHaveClass('kit-live-status', 'kw-status');
    expect(row.querySelector('.kit-live-status i')).toBeInTheDocument();
    expect(within(row).getByText('Volleyball')).toBeInTheDocument();
    expect(within(row).getByText('Set 3')).toBeInTheDocument();
    expect(within(row).getByText('12s ago')).toBeInTheDocument();
    const colours = deriveTeamColours('#ff0000', '#0000ff');
    expect(row.style.getPropertyValue('--team-a-core')).toBe(colours.A.core);
    expect(row.style.getPropertyValue('--team-b-core')).toBe(colours.B.core);
  });

  it("puts each side's sets and points into the accessible name; sports without sets keep bare numbers", () => {
    renderRow({ ...base, sport: 'football', scorecardKind: 'goals', setsA: 1, setsB: 2, pointsA: 3, pointsB: 2 });
    expect(screen.getByRole('link', { name: 'Watch live: Reds versus Blues, Reds 3, Blues 2' })).toBeInTheDocument();
  });

  it('omits missing scores from the accessible name instead of inventing zeros', () => {
    renderRow({ ...base, pointsA: undefined, setsA: undefined });
    const row = screen.getByRole('link', { name: 'Watch live: Reds versus Blues, Reds, Blues 1 set 16' });
    expect(row).toBeInTheDocument();
  });

  it.each([[90000, 'Live', '.kit-live-status'], [90001, 'Paused', '.kit-live-paused']])(
    'uses the shared pill word at the 90 second boundary: %i ms is %s',
    (age, word, selector) => {
      renderRow({ ...base, lastEventAt: NOW - age });
      const row = screen.getByRole('link', { name: /Reds versus Blues/ });
      expect(row.querySelector(selector)).toHaveTextContent(word);
    },
  );

  it.each([
    ['volleyball', 'volleyball', 1, '1 set'],
    ['volleyball', 'volleyball', 0, '0 sets'],
    ['tennis', 'tennis', 1, '1 set'],
    ['badminton', 'volleyball', 1, '1 game'],
    ['badminton', 'volleyball', 0, '0 games'],
    ['tabletennis', 'volleyball', 1, '1 game'],
    ['tabletennis', 'volleyball', 0, '0 games'],
  ])('%s counts %i as %s', (sport, scorecardKind, count, label) => {
    renderRow({ ...base, sport, scorecardKind, setsA: count, setsB: 2 });
    const unit = screen.getByLabelText(label);
    expect(unit).toHaveTextContent(`${count}${label.split(' ')[1]}`);
  });

  it.each([['football', 'goals'], ['cricket', 'cricket']])('%s rows show no set or game tally', (sport, scorecardKind) => {
    renderRow({ ...base, sport, scorecardKind, setsA: 1, setsB: 2, pointsA: 3, pointsB: 2, periodLabel: '2nd half' });
    const row = screen.getByRole('link', { name: /Reds versus Blues/ });
    expect(within(row).queryByLabelText(/set|game/)).not.toBeInTheDocument();
    expect(row).not.toHaveTextContent(/\bsets?\b|\bgames?\b/i);
    expect(within(row).getByText('3')).toBeInTheDocument();
  });

  it('hides missing feed values instead of inventing defaults', () => {
    renderRow({
      ...base,
      pointsA: undefined,
      setsA: undefined,
      periodLabel: undefined,
      lastEventAt: undefined,
    });
    const row = screen.getByRole('link', { name: /Reds versus Blues/ });
    expect(within(row).queryByText('18')).not.toBeInTheDocument();
    // Only side A's set count is missing; side B's real count still shows.
    expect(within(row).getAllByLabelText(/set/)).toHaveLength(1);
    expect(within(row).getByLabelText('1 set')).toBeInTheDocument();
    expect(within(row).queryByText('Set 3')).not.toBeInTheDocument();
    expect(within(row).queryByText(/ago/)).not.toBeInTheDocument();
    expect(within(row).queryByText('Live')).not.toBeInTheDocument();
    expect(within(row).queryByText('Paused')).not.toBeInTheDocument();
    expect(within(row).getByText('16')).toBeInTheDocument();
  });
});
