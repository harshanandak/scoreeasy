import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import KitFinish from './KitFinish';
import { finishFromQuickResult } from './finishModel';

const setsResult = {
  team1: 'Chennai Challengers', team2: 'Kochi Spikers',
  score1: 3, score2: 1, winner: 'Chennai Challengers',
  sets: [
    { score1: 25, score2: 21, completed: true }, { score1: 22, score2: 25, completed: true },
    { score1: 25, score2: 19, completed: true }, { score1: 25, score2: 23, completed: true },
  ],
};

const card = (over = {}) => ({
  model: finishFromQuickResult(setsResult, { kind: 'sets' }),
  sportId: 'volleyball',
  sportName: 'Volleyball',
  meta: 'Best of 5 · 1h 12m',
  date: '2026-12-05T12:00:00.000Z',
  venue: 'Chennai Indoor Arena',
  team1Colour: '#d62828',
  team2Colour: '#1d4ed8',
  ...over,
});

describe('KitFinish — Kit Craft finish (2026-12-06)', () => {
  it('roots in the board wash with a badge, Full time and the sport meta — no header Done', () => {
    const { container } = render(<KitFinish {...card()} reduceMotion />);
    const root = screen.getByRole('region', { name: /match result/i });
    expect(root).toHaveClass('sb', 'kit-finish');
    expect(root).toHaveAttribute('data-team-board');
    expect(container.querySelector('.kit-fin-badge')).not.toBeNull();
    expect(screen.getByText('Full time')).toBeInTheDocument();
    expect(screen.getByText('Volleyball · Best of 5 · 1h 12m')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^done$/i })).toBeNull();
  });

  it('says No result for an abandoned match', () => {
    render(<KitFinish {...card({
      model: finishFromQuickResult({ team1: 'A', team2: 'B', score1: 1, score2: 0, winner: 'A', resultType: 'abandoned' }, { kind: 'sets' }),
    })} reduceMotion />);
    expect(screen.getByText('No result')).toBeInTheDocument();
  });

  it('renders the winner big with the gold tag and the runner-up on its own compact card', () => {
    const { container } = render(<KitFinish {...card()} reduceMotion />);
    const winner = screen.getByTestId('winner-card');
    expect(winner).toHaveTextContent('Chennai Challengers');
    expect(winner).toHaveTextContent('3');
    expect(winner).toHaveTextContent('sets');
    expect(winner.querySelector('.kit-fin-medallion')).toHaveTextContent('Winner');
    const runner = container.querySelector('.kit-fin-runner');
    expect(runner).toHaveTextContent('Kochi Spikers');
    expect(runner).toHaveTextContent('1');
    // Each side shows its own score: the big card is not a combined scoreline.
    expect(winner).not.toHaveTextContent('3–1');
  });

  it('keeps the trophy and confetti, never the name loop', () => {
    render(<KitFinish {...card()} reduceMotion={false} />);
    expect(screen.getByTestId('finish-trophy')).toBeInTheDocument();
    expect(screen.getByTestId('finish-confetti')).toBeInTheDocument();
    expect(screen.queryByTestId('finish-circle')).toBeNull();
  });

  it('level chips carry no colour dot', () => {
    const kabaddiDraw = {
      team1: 'Chennai Raiders', team2: 'Mumbai Warriors', score1: 31, score2: 31,
      winner: 'Draw', sport: 'kabaddi',
      kabaddi: { state: { teams: [
        { score: { touch: 15, bonus: 3, tackleBase: 7, superTackleExtra: 1, allOut: 8 } },
        { score: { touch: 15, bonus: 3, tackleBase: 7, superTackleExtra: 1, allOut: 8 } },
      ] } },
    };
    const { container } = render(<KitFinish {...card({
      model: finishFromQuickResult(kabaddiDraw, { kind: 'goals', unit: 'point' }),
    })} reduceMotion />);
    expect(screen.getByTestId('level-card')).toBeInTheDocument();
    const plain = container.querySelectorAll('.kit-fin-chip.plain');
    expect(plain.length).toBeGreaterThan(0);
    expect(container.querySelector('.kit-fin-chip:not(.plain)')).toBeNull();
  });

  it('shows a Go, the full-width share trigger and only working navigation buttons', () => {
    const primary = { label: 'Rematch', onClick: vi.fn() };
    const secondary = [
      { label: 'Scorecard', onClick: vi.fn() },
      { label: 'History', onClick: vi.fn() },
      { label: 'Home' }, // no handler: omitted, never disabled
      { label: 'Dead', onClick: vi.fn(), disabled: true }, // disabled: omitted
    ];
    const { container } = render(<KitFinish {...card({ primary, secondary })} reduceMotion />);
    expect(container.querySelectorAll('.se-go')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /^rematch$/i }));
    expect(primary.onClick).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /share score card/i })).toHaveClass('se-ctl');
    expect(screen.getByRole('button', { name: /^scorecard$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^history$/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^home$/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /^dead$/i })).toBeNull();
    expect([...container.querySelectorAll('button')].filter((b) => b.disabled)).toEqual([]);
  });

  it('renders no Go when the primary is omitted (reopened results)', () => {
    const { container } = render(<KitFinish {...card({ secondary: [{ label: 'History', onClick: vi.fn() }] })} reduceMotion />);
    expect(container.querySelector('.se-go')).toBeNull();
    expect(screen.getByRole('button', { name: /^history$/i })).toBeInTheDocument();
  });

  it('never splits a winner name mid-word: long single words shrink a step', () => {
    const sets = [
      { score1: 25, score2: 21, completed: true }, { score1: 22, score2: 25, completed: true },
      { score1: 25, score2: 19, completed: true }, { score1: 25, score2: 23, completed: true },
    ];
    const show = (team1, team2) => render(<KitFinish {...card({
      model: finishFromQuickResult({ team1, team2, score1: 3, score2: 1, winner: team1, sets }, { kind: 'sets' }),
    })} reduceMotion />);
    // Ordinary names (longest word 11 chars) get no tier class.
    let view = show('Chennai Challengers', 'Kochi Spikers');
    expect(screen.getByRole('heading', { level: 1 }).className.split(' ')).toEqual(['kit-fin-name']);
    view.unmount();
    // A 16-character word shrinks one step.
    view = show('Chennai Challengers', 'Ramarajanramanuj');
    expect(screen.getByRole('heading', { level: 1 }).className.split(' ')).toEqual(['kit-fin-name']);
    expect(document.querySelector('.kit-fin-runner .runner-name').className.split(' ')).toEqual(['runner-name', 'is-long']);
    view.unmount();
    // Longer than 16 characters shrinks two steps.
    view = show('Ramarajanramanuji', 'Kochi Spikers');
    expect(screen.getByRole('heading', { level: 1 }).className.split(' ')).toEqual(['kit-fin-name', 'is-xlong']);
    view.unmount();
  });

  it('shrinks multi-innings scores instead of running past the card', () => {
    const testModel = {
      outcome: 'win',
      winnerSide: 'team1',
      headline: 'Alpha',
      detail: 'Won by 50 runs',
      team1: { name: 'Alpha', score: '210/all & 150/all', unit: 'innings' },
      team2: { name: 'Beta', score: '190/all & 120/all', unit: 'innings' },
      chips: [],
      ariaSummary: 'Alpha 210/all & 150/all, Beta 190/all & 120/all. Alpha won.',
    };
    const { container } = render(<KitFinish {...card({ model: testModel })} reduceMotion />);
    expect(container.querySelector('.kit-fin-big').className.split(' ')).toEqual(['kit-fin-big', 'is-xlong']);
    expect(container.querySelector('.runner-score').className.split(' ')).toEqual(['runner-score', 'is-xlong']);
    // Short scores keep full size.
    const { container: short } = render(<KitFinish {...card()} reduceMotion />);
    expect(short.querySelector('.kit-fin-big').className.split(' ')).toEqual(['kit-fin-big']);
    expect(short.querySelector('.runner-score').className.split(' ')).toEqual(['runner-score']);
  });

  it('tiers scores by rendered width, not character count (#315)', () => {
    const show = (score1, score2) => {
      const view = render(<KitFinish {...card({
        model: {
          outcome: 'win', winnerSide: 'team1', headline: 'Alpha', detail: 'Won',
          team1: { name: 'Alpha', score: score1, unit: null },
          team2: { name: 'Beta', score: score2, unit: null },
          chips: [], ariaSummary: '',
        },
      })} reduceMotion />);
      const big = view.container.querySelector('.kit-fin-big').className.split(' ');
      const runner = view.container.querySelector('.runner-score').className.split(' ');
      view.unmount();
      return { big, runner };
    };
    // Narrow glyphs: 7 characters but only ~2.7em wide — fits at full size even
    // though the old character count (>6) shrank it.
    expect(show('210/all', '190/all')).toEqual({ big: ['kit-fin-big'], runner: ['runner-score'] });
    // 8 full-width digits (~3.8em) need one step down.
    expect(show('12345678', '1').big).toEqual(['kit-fin-big', 'is-long']);
    // 11 full-width digits (~5.3em) overflowed at is-long under the old count
    // thresholds; width-aware tiering sends them to the wrapping xlong step.
    expect(show('12345678901', '1').big).toEqual(['kit-fin-big', 'is-xlong']);
  });

  it('keeps the nav row one line: short labels with the full wording spoken', () => {
    render(<KitFinish {...card({
      secondary: [
        { label: 'Details', ariaLabel: 'Match details', onClick: vi.fn() },
        { label: 'History', onClick: vi.fn() },
        { label: 'Home', onClick: vi.fn() },
      ],
    })} reduceMotion />);
    const details = screen.getByRole('button', { name: 'Match details' });
    expect(details).toHaveTextContent('Details');
    expect(details).not.toHaveTextContent('Match details');
  });
});
