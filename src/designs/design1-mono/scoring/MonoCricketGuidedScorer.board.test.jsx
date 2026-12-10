import { confirmEarlyFinish } from '../../../test/confirmEarlyFinish';
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import MonoCricketGuidedScorer from './MonoCricketGuidedScorer';
import { applyDelivery, createInnings, makeDelivery, makeFormat } from '../../../utils/cricketEngine';
import { contrastReport, deriveTeamColours } from '../../../lib/teamColour';

const format = makeFormat({ name: 'T20', oversPerInnings: 20 });
function board(props = {}) {
  return render(<MonoCricketGuidedScorer format={format} striker="Rohit" nonStriker="Virat" bowler="Jasprit" battingTeamName="Falcons" team1Color="#2563eb" team2Color="#fbbf24" {...props} />);
}

describe('cricket team-colour board', () => {
  it('puts the opposition, players and six legal-ball slots in one facts card', () => {
    const { container } = board({ oppositionName: 'Kings', oppositionScore: { runs: 164, wickets: 7, balls: 120 }, target: 165 });
    const facts = screen.getByRole('region', { name: 'Innings facts' });
    expect(within(facts).getByText('Kings')).toBeInTheDocument();
    expect(within(facts).getByText('164/7')).toBeInTheDocument();
    expect(within(facts).getByText('Striker', { exact: true })).toBeInTheDocument();
    expect(within(facts).getByText('Non-striker', { exact: true })).toBeInTheDocument();
    expect(within(facts).getByText('Bowler', { exact: true })).toBeInTheDocument();
    expect(facts.querySelectorAll('.mono-over-pip-empty')).toHaveLength(6);
    expect(facts.querySelector('.dot')).toBeNull();
    expect(container.querySelector('.ck-target')).toHaveTextContent('Target 165');
    expect(within(screen.getByRole('group', { name: 'Runs' })).getAllByRole('button').map(key => key.textContent)).toEqual(['0', '1', '2', '3', '4', '6']);
  });

  it('shows innings 1 pace, overs left and projection from ball one', () => {
    board();
    const pace = () => screen.getByTestId('innings1-pace');
    expect(pace()).toHaveTextContent('CRR 0.00');
    expect(pace()).toHaveTextContent('20 ov left');
    expect(pace()).toHaveTextContent('Proj —');

    fireEvent.click(screen.getByRole('button', { name: 'Four' }));
    expect(pace()).toHaveTextContent('CRR 24.00');
    expect(pace()).toHaveTextContent('19.5 ov left');
    expect(pace()).toHaveTextContent('Proj 480');
  });

  it('shows ball-count pace when the guided format has no over cap', () => {
    board({ format: { ...format, trackOvers: false, oversPerInnings: null, ballsPerOver: 5, maxBalls: 100 } });
    const pace = () => screen.getByTestId('innings1-pace');
    expect(pace()).toHaveTextContent('100 balls left');
    expect(pace()).toHaveTextContent('Proj —');

    fireEvent.click(screen.getByRole('button', { name: 'Four' }));
    expect(pace()).toHaveTextContent('99 balls left');
    expect(pace()).toHaveTextContent('Proj 400');
  });

  it('keeps the innings 2 chase row unchanged', () => {
    board({ target: 165 });
    expect(screen.queryByTestId('innings1-pace')).not.toBeInTheDocument();
    const chase = screen.getByTestId('chase-need');
    expect(chase).toHaveTextContent('NEED 165 OFF 120');
    expect(chase).toHaveTextContent('RRR 8.25');
    expect(chase).toHaveTextContent('Target 165');
  });

  it('keeps the completed partnership out of the new pair’s figures', () => {
    board({ squad: { batting: ['Anya'] } });
    fireEvent.click(screen.getByRole('button', { name: 'Four' }));
    const partnership = within(screen.getByTestId('partnership'));
    expect(partnership.getByText('Partnership')).toBeInTheDocument();
    expect(partnership.getByText('4 (1)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Wicket' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bowled' }));
    fireEvent.click(screen.getByRole('button', { name: 'Anya' }));
    expect(within(screen.getByTestId('partnership')).getByText('0 (0)')).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Innings status' })).toHaveTextContent('Last ball W');
    expect(screen.getByText('4 runs')).toBeInTheDocument();
  });

  it('shows Undo, innings status and More, with a ball-free strike swap in options', () => {
    board();
    const utility = within(screen.getByRole('group', { name: 'Scoring utilities' }));
    const undo = utility.getByRole('button', { name: 'Undo last ball' });
    const status = utility.getByRole('status', { name: 'Innings status' });
    const more = utility.getByRole('button', { name: 'More options' });
    expect(utility.getAllByRole('button')).toEqual([undo, more]);
    expect(undo).toHaveTextContent(/^Undo$/);
    expect(undo).toBeDisabled();
    expect(undo).toHaveAccessibleDescription('Nothing to undo');
    expect(status).toHaveTextContent('First innings');
    expect(within(status).getByText('T20')).toBeInTheDocument();
    expect(more).toHaveTextContent(/^More$/);
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Swap strike' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Four' }));
    expect(status).toHaveTextContent('Last ball 4');
    expect(undo).toHaveAccessibleDescription('Back to 0.0 · 0/0');
    expect(screen.getByTestId('striker-name')).toHaveTextContent('Rohit');
    fireEvent.click(more);
    const options = screen.getByRole('dialog', { name: 'Match options' });
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('more-sheet').id).toBe(more.getAttribute('aria-controls'));
    fireEvent.click(within(options).getByRole('button', { name: 'Swap strike' }));
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(options).not.toBeInTheDocument();
    expect(screen.getByTestId('striker-name')).toHaveTextContent('Virat');
    expect(screen.getByTestId('hero-score')).toHaveTextContent('4/0');
    expect(status).toHaveTextContent('Last ball 4');
    expect(screen.getAllByTestId('over-pip')).toHaveLength(1);
  });

  it('shows the latest ball in a chase, ignoring an intervening dead ball and penalty', () => {
    board({ target: 165 });
    const status = screen.getByRole('status', { name: 'Innings status' });
    expect(status).toHaveTextContent('Second innings');
    fireEvent.click(screen.getByRole('button', { name: 'Dot' }));
    expect(status).toHaveTextContent('Last ball ·');
    fireEvent.click(screen.getByRole('button', { name: 'Extras' }));
    fireEvent.click(screen.getByRole('button', { name: 'Wide (+1)' }));
    expect(status).toHaveTextContent('Last ball wd');
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dead ball' }));
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    fireEvent.click(screen.getByRole('button', { name: 'Penalty +5' }));
    expect(status).toHaveTextContent('Last ball wd');
  });

  it('keeps every secondary action at the 48px touch minimum', () => {
    board();
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    for (const button of screen.getByTestId('more-sheet').querySelectorAll('.menu-row .pill')) {
      expect(parseFloat(getComputedStyle(button).minHeight), button.textContent).toBeGreaterThanOrEqual(48);
    }
  });
  it.each([
    ['Dot', 0, 1], ['Single', 1, 1], ['Four', 4, 1], ['Six', 6, 1],
    ['Run 2', 2, 1], ['Run 3', 3, 1], ['5 runs', 5, 1], ['7 runs', 7, 1],
    ['Wide (+1)', 1, 0], ['No Ball (+1)', 1, 0], ['Bye (+1)', 1, 1], ['Leg-bye (+1)', 1, 1],
  ])('keeps %s and its undo truthful', (label, runs, balls) => {
    const { container } = board();
    if (['5 runs', '7 runs', 'Wide (+1)', 'No Ball (+1)', 'Bye (+1)', 'Leg-bye (+1)'].includes(label)) {
      fireEvent.click(screen.getByRole('button', { name: 'Extras' }));
    }
    fireEvent.click(screen.getByRole('button', { name: label }));
    expect(screen.getByTestId('hero-score')).toHaveTextContent(`${runs}/0`);
    expect(container.querySelector('.ck-hero-ov')).toHaveTextContent(`${balls ? '0.1' : '0'} / 20 ov`);
    fireEvent.click(screen.getByRole('button', { name: 'Undo last ball' }));
    expect(screen.getByTestId('hero-score')).toHaveTextContent('0/0');
    expect(screen.queryAllByTestId('over-pip')).toHaveLength(0);
  });

  it('uses the configured powerplay label through a scoring correction', () => {
    board({ format: { ...format, powerplay: [{ start: 1, end: 6, label: 'Powerplay 1' }] } });
    expect(screen.getByText('Powerplay 1').closest('.cricket-who')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Extras' }));
    fireEvent.click(screen.getByRole('button', { name: 'No Ball (+1)' }));
    expect(screen.getByTestId('freehit-badge')).toHaveTextContent('FREE HIT');
    expect(screen.getByText('Powerplay 1').closest('.cricket-who')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Undo last ball' }));
    expect(screen.queryByTestId('freehit-badge')).not.toBeInTheDocument();
    expect(screen.getByText('Powerplay 1').closest('.cricket-who')).toBeInTheDocument();
  });

  it('opens the engine-derived batting and bowling cards from options', () => {
    board();
    fireEvent.click(screen.getByRole('button', { name: 'Four' }));
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    const batting = screen.getByRole('region', { name: 'Batting card' });
    expect(within(batting).getByRole('columnheader', { name: '4s' })).toBeInTheDocument();
    expect(within(batting).getByRole('row', { name: /Rohit/ })).toHaveTextContent('400.00');
    expect(screen.getByRole('region', { name: 'Bowling card' })).toHaveTextContent('Jasprit');
  });
  it('uses the batting team identity without a decorative mark and keeps shared controls', () => {
    const { container } = board();
    expect(screen.getByText('Falcons batting')).toBeInTheDocument();
    expect(container.querySelector('[data-cricket-board]')).toHaveStyle({ '--team-a-core': deriveTeamColours('#2563eb', '#fbbf24').A.core });
    expect(screen.getByRole('region', { name: 'Batting innings' }).querySelector('.cricket-mark, .dot')).toBeNull();
    expect(screen.getByRole('button', { name: 'Finish' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo last ball' })).toBeDisabled();
  });

  it('shows the actual restore score and over, including illegal deliveries', () => {
    board();
    fireEvent.click(screen.getByRole('button', { name: 'Four' }));
    fireEvent.click(screen.getByRole('button', { name: 'Extras' }));
    fireEvent.click(screen.getByRole('button', { name: 'No Ball (+1)' }));
    expect(screen.getByRole('button', { name: 'Undo last ball' })).toHaveAccessibleDescription('Back to 0.1 · 4/0');
    expect(screen.getByText('5 runs')).toBeInTheDocument();
    expect(screen.getAllByTestId('over-pip').map(pip => pip.textContent)).toEqual(['4', 'nb']);
    fireEvent.click(screen.getByRole('button', { name: 'Undo last ball' }));
    expect(screen.queryByTestId('freehit-badge')).not.toBeInTheDocument();
    expect(screen.getByTestId('hero-score')).toHaveTextContent('4/0');
    expect(screen.getByRole('button', { name: 'Undo last ball' })).toHaveAccessibleDescription('Back to 0.0 · 0/0');
  });

  it('restores a chase and keeps the bar accessible in power mode', () => {
    const initialInnings = applyDelivery(createInnings({ striker: 'Rohit', nonStriker: 'Virat', bowler: 'Jasprit', target: 165 }), makeDelivery({ batsmanRuns: 4 }), format);
    board({ initialInnings });
    expect(screen.getByText(/Over 0.1 · Chasing 165/)).toBeInTheDocument();
    expect(screen.getByTestId('chase-need')).toHaveTextContent('NEED 161 OFF 119');
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    fireEvent.click(screen.getByRole('button', { name: 'Power' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close sheet' }));
    expect(screen.getByRole('button', { name: 'Undo last ball' })).toBeEnabled();
  });

  it('Finish calls the existing innings handoff with the settled engine state', () => {
    const onComplete = vi.fn();
    board({ onComplete });
    fireEvent.click(screen.getByRole('button', { name: 'Four' }));
    fireEvent.click(screen.getByRole('button', { name: 'Finish' })); confirmEarlyFinish();
    expect(onComplete).toHaveBeenCalledWith(expect.objectContaining({ runs: 4, reason: 'manual-match' }));
  });

  it.each([['#2563eb', '#fbbf24'], ['#ffffff', '#ffffff'], ['#ff0000', '#00ff00']])('passes every label and mark contrast pair for %s / %s', (a, b) => {
    for (const [label, ratio, minimum] of contrastReport(deriveTeamColours(a, b))) expect(ratio, label).toBeGreaterThanOrEqual(minimum);
  });
});
