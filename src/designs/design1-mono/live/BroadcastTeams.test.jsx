import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import BroadcastTeams from './BroadcastTeams';
import { cricketBroadcastModel } from './cricketBroadcastModel';

const META = {
  teamA: { name: 'Chennai Challengers', color: '#bb0012' },
  teamB: { name: 'Mumbai Mavericks', color: '#1d4ccc' },
};

const SETS_SNAPSHOT = {
  sport: 'volleyball',
  status: 'live',
  pointsA: 18,
  pointsB: 16,
  setsA: 1,
  setsB: 1,
  setScores: [{ a: 25, b: 21 }, { a: 22, b: 25 }],
  servingTeam: 'A',
  currentUnit: 3,
  periodLabel: 'Set 3',
  lastEventAt: 1000,
};

describe('BroadcastTeams sets cards', () => {
  it('uses the fixed-size card class, keeps the detail row, and shows no Serving text', () => {
    const { container } = render(<BroadcastTeams snapshot={SETS_SNAPSHOT} meta={META} />);
    expect(container.querySelectorAll('.broadcast-team-fixed')).toHaveLength(2);
    expect(container.querySelectorAll('.broadcast-detail')).toHaveLength(2);
    expect(container).not.toHaveTextContent(/serving/i);
  });

  it.each(['live', 'paused'])('puts the watermark only on the serving team while %s', (status) => {
    render(<BroadcastTeams snapshot={{ ...SETS_SNAPSHOT, status }} meta={META} />);
    const serving = screen.getByRole('region', { name: 'Chennai Challengers, serving' });
    expect(serving.querySelector('.broadcast-mark')).not.toBeNull();
    const other = screen.getByRole('region', { name: 'Mumbai Mavericks' });
    expect(other.querySelector('.broadcast-mark')).toBeNull();
  });

  it('never puts the serving watermark or accessible serving name on a Final', () => {
    render(<BroadcastTeams snapshot={{ ...SETS_SNAPSHOT, status: 'final', pointsA: 25, pointsB: 23, setsA: 3, setsB: 1 }} meta={META} />);
    expect(screen.queryByRole('region', { name: 'Chennai Challengers, serving' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Chennai Challengers' }).querySelector('.broadcast-mark')).toBeNull();
    expect(screen.getByRole('region', { name: 'Chennai Challengers' })).toHaveTextContent('25');
    expect(screen.getByRole('region', { name: 'Chennai Challengers' })).toHaveTextContent('3 sets won');
  });
});

describe('cricketBroadcastModel', () => {
  const snapshot = {
    sport: 'cricket',
    status: 'live',
    pointsA: 168,
    pointsB: 142,
    currentUnit: 2,
    periodLabel: 'Mumbai Mavericks 142/3 (16.4 ov) · Target 169',
  };

  it('derives the hero and chase only from the public snapshot line', () => {
    const model = cricketBroadcastModel(snapshot, META);
    expect(model).toMatchObject({
      battingSide: 'B',
      battingName: 'Mumbai Mavericks',
      innings: 2,
      runs: 142,
      wickets: 3,
      balls: 100,
      target: 169,
      needed: 27,
      oppositionSide: 'A',
      oppositionRuns: 168,
    });
    expect(model.crr).toBeCloseTo(8.52);
    expect(model.chasePercent).toBeCloseTo(84.02, 1);
  });

  it('drops NEED and RRR once a chase is final, keeping the target', () => {
    const model = cricketBroadcastModel({ ...snapshot, status: 'final', resultType: 'abandoned' }, META);
    expect(model.needed).toBeNull();
    expect(model.rrr).toBeNull();
    expect(model.target).toBe(169);
  });

  it('reads quick-cricket overs, which carry no "ov" suffix', () => {
    const model = cricketBroadcastModel({ ...snapshot, periodLabel: 'Mumbai Mavericks 142/3 (16.4) · Target 169' }, META);
    expect(model.balls).toBe(100);
    expect(model.oversText).toBe('16.4 ov');
    expect(model.crr).toBeCloseTo(8.52);
  });

  it('leaves unavailable player, partnership, over, total-over and required-rate values absent', () => {
    const model = cricketBroadcastModel(snapshot, META);
    expect(model.players).toBeNull();
    expect(model.partnership).toBeNull();
    expect(model.over).toBeNull();
    expect(model.totalOvers).toBeNull();
    expect(model.ballsLeft).toBeNull();
    expect(model.rrr).toBeNull();
  });

  it('hides NEED once the batting side has reached its target', () => {
    const reached = { ...snapshot, pointsB: 170, periodLabel: 'Mumbai Mavericks 170/3 (18.2 ov) · Target 169' };
    const model = cricketBroadcastModel(reached, META);
    expect(model.needed).toBeNull();
    render(<BroadcastTeams snapshot={reached} meta={META} />);
    const hero = screen.getByRole('region', { name: 'Batting innings' });
    expect(within(hero).queryByText(/NEED/)).toBeNull();
    expect(within(hero).getByText(/Target 169/)).toBeInTheDocument();
  });
});

describe('BroadcastTeams cricket', () => {
  it('renders the hero and facts card without inventing missing player or over details', () => {
    const snapshot = {
      sport: 'cricket',
      status: 'live',
      pointsA: 168,
      pointsB: 142,
      currentUnit: 2,
      periodLabel: 'Mumbai Mavericks 142/3 (16.4 ov) · Target 169',
    };
    render(<BroadcastTeams snapshot={snapshot} meta={META} />);
    const hero = screen.getByRole('region', { name: 'Batting innings' });
    expect(within(hero).getByText(/Mumbai Mavericks batting/)).toBeInTheDocument();
    expect(within(hero).getByText('142')).toBeInTheDocument();
    expect(within(hero).getByText('/3')).toBeInTheDocument();
    expect(within(hero).getByText(/CRR 8\.52/)).toBeInTheDocument();
    expect(within(hero).getByText(/Target 169/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Innings facts' })).toBeInTheDocument();
    expect(screen.queryByText('Striker')).toBeNull();
    expect(screen.queryByText('Partnership')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Over deliveries' })).toBeNull();
    expect(screen.getByRole('progressbar', { name: 'Chase progress' })).toHaveAttribute('aria-valuenow', '142');
  });
});
