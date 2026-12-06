import { describe, expect, it } from 'vitest';
import { finishFromQuickResult, finishFromVerdict, kabaddiBreakdownChips } from './finishModel';
import { matchVerdict } from '../../../utils/matchVerdict';

// Kit Craft finish (2026-12-06): cricket summary chips and kabaddi breakdown chips come only
// from persisted data — never fabricated.

function limitedT20(over = {}) {
  return {
    team1: 'Chennai CC', team2: 'Mumbai CC',
    team1Score: { runs: 168, wickets: 7, balls: 120, ...(over.t1 || {}) },
    team2Score: { runs: 170, wickets: 3, balls: 111, ...(over.t2 || {}) },
    format: { preset: 'T20', overs: 20, players: 11 },
  };
}

describe('cricket summary chips (limited overs)', () => {
  // The middot separator rides on a non-breaking space so a wrap never strands it at
  // the start of a line.
  const NBSP = String.fromCharCode(160);
  it('ships Format and Target chips from the persisted format and first innings', () => {
    const m = finishFromQuickResult(limitedT20(), { kind: 'cricket', maxWickets: 10 });
    expect(m.chips.slice(0, 2)).toEqual([
      { key: 'format', label: 'Format', score: 'T20 · 20 ov', side: null },
      { key: 'target', label: 'Target', score: '169', side: null },
    ]);
  });

  it('carries the chase time in the detail and a Balls-left chip only when balls persisted', () => {
    const m = finishFromQuickResult(limitedT20(), { kind: 'cricket', maxWickets: 10 });
    expect(m.detail).toBe(`Won by 7 wickets${NBSP}· 9 balls left`);
    expect(m.chips.find((c) => c.key === 'balls-left')).toEqual(
      { key: 'balls-left', label: 'Balls left', score: '9', side: null },
    );
  });

  it('omits Balls left when the format is unlimited', () => {
    const m = finishFromQuickResult(limitedT20(), { kind: 'cricket', maxWickets: 10 });
    expect(m.chips.some((c) => c.key === 'balls-left')).toBe(true);
    const unlimited = finishFromQuickResult(
      { ...limitedT20(), format: { preset: 'custom', players: 11 } }, { kind: 'cricket', maxWickets: 10 });
    expect(unlimited.detail).toBe('Won by 7 wickets');
    expect(unlimited.chips.some((c) => c.key === 'balls-left')).toBe(false);
  });

  it('never prints Balls left when the chase has no persisted balls', () => {
    const noBalls = limitedT20({ t2: { runs: 170, wickets: 3 } });
    delete noBalls.team2Score.balls;
    const m = finishFromQuickResult(noBalls, { kind: 'cricket', maxWickets: 10 });
    expect(m.detail).toBe('Won by 7 wickets');
    expect(m.chips.some((c) => c.key === 'balls-left')).toBe(false);
  });

  it('never prints Balls left or a chase suffix when the defending side won', () => {
    const defended = limitedT20({
      t1: { runs: 168, wickets: 7, balls: 120 },
      t2: { runs: 150, wickets: 9, balls: 118 },
    });
    const m = finishFromQuickResult(defended, { kind: 'cricket', maxWickets: 10 });
    expect(m).toMatchObject({ winnerSide: 'team1', detail: 'Won by 18 runs' });
    expect(m.chips.some((c) => c.key === 'balls-left')).toBe(false);
  });

  it('never fabricates top bat or best bowling without persisted per-ball stats', () => {
    const m = finishFromQuickResult(limitedT20(), { kind: 'cricket', maxWickets: 10 });
    expect(m.chips.some((c) => c.key.startsWith('top-bat'))).toBe(false);
    expect(m.chips.some((c) => c.key === 'best-bowling')).toBe(false);
  });

  it('reads top bat per side and the best bowling from persisted guided innings', () => {
    const guided = {
      ...limitedT20(),
      battingOrder: ['team1', 'team2'],
      team1Id: 'team1',
      team2Id: 'team2',
      guidedInnings: [
        {
          teamId: 'team1',
          deliveries: [
            { striker: 'K. Rao', bowler: 'S. Iyer', batsmanRuns: 4, legal: true },
            { striker: 'K. Rao', bowler: 'S. Iyer', batsmanRuns: 6, legal: true },
            { striker: 'A. Das', bowler: 'S. Iyer', batsmanRuns: 1, legal: true },
            { striker: 'K. Rao', bowler: 'R. Mehta', batsmanRuns: 2, legal: true, wicket: { type: 'bowled', out: 'K. Rao' } },
          ],
        },
        {
          teamId: 'team2',
          deliveries: [
            { striker: 'R. Mehta', bowler: 'A. Das', batsmanRuns: 4, legal: true },
            { striker: 'R. Mehta', bowler: 'A. Das', batsmanRuns: 4, legal: true },
          ],
        },
      ],
    };
    const m = finishFromQuickResult(guided, { kind: 'cricket', maxWickets: 10 });
    expect(m.chips).toContainEqual(
      { key: 'top-bat-team1', label: 'Chennai CC top bat', score: 'K. Rao 12 (3)', side: 'team1' },
    );
    expect(m.chips).toContainEqual(
      { key: 'top-bat-team2', label: 'Mumbai CC top bat', score: 'R. Mehta 8* (2)', side: 'team2' },
    );
    expect(m.chips).toContainEqual(
      { key: 'best-bowling', label: 'Best bowling', score: 'R. Mehta 1/2', side: 'team2' },
    );
  });

  it('keeps a level limited-overs score a chipless tie', () => {
    const m = finishFromQuickResult({
      ...limitedT20({ t2: { runs: 168, wickets: 9, balls: 120 } }),
    }, { kind: 'cricket', maxWickets: 10 });
    expect(m).toMatchObject({ outcome: 'draw', headline: 'Match tied', chips: [] });
  });

  it('attributes a second innings by its original position, not the filtered order', () => {
    // guidedInnings[0] is missing (only the chase was persisted with per-ball detail):
    // the final must still map to battingOrder[1], never battingOrder[0].
    const guided = {
      ...limitedT20(),
      battingOrder: ['team1', 'team2'],
      team1Id: 'team1',
      team2Id: 'team2',
      guidedInnings: [
        null,
        {
          deliveries: [
            { striker: 'R. Mehta', bowler: 'A. Das', batsmanRuns: 4, legal: true },
            { striker: 'R. Mehta', bowler: 'A. Das', batsmanRuns: 4, legal: true },
          ],
        },
      ],
    };
    const m = finishFromQuickResult(guided, { kind: 'cricket', maxWickets: 10 });
    expect(m.chips).not.toContainEqual(expect.objectContaining({ key: 'top-bat-team1' }));
    expect(m.chips).toContainEqual(
      { key: 'top-bat-team2', label: 'Mumbai CC top bat', score: 'R. Mehta 8* (2)', side: 'team2' },
    );
  });
});

describe('cricket summary chips (tournament verdict)', () => {
  it('chips the saved limited-overs match with format, target and the chase time', () => {
    const match = {
      id: 'm1', team1Id: 1, team2Id: 2, status: 'completed', winner: 1,
      battingOrder: [2, 1],
      team1Score: { runs: 101, wickets: 6, balls: 60 },
      team2Score: { runs: 100, wickets: 9, balls: 60 },
      format: { preset: 'T20', overs: 20, players: 11 },
    };
    const verdict = matchVerdict({ ...match, kind: 'cricket', team1: 'Alpha', team2: 'Beta', winnerSide: 'team1' });
    const m = finishFromVerdict(verdict, { team1Name: 'Alpha', team2Name: 'Beta', match });
    expect(m.chips.slice(0, 2)).toEqual([
      { key: 'format', label: 'Format', score: 'T20 · 20 ov', side: null },
      { key: 'target', label: 'Target', score: '101', side: null },
    ]);
    expect(m.detail).toMatch(/^Won by 4 wickets/);
  });
});

describe('kabaddi breakdown chips', () => {
  const kabaddiResult = (scores) => ({
    team1: 'Chennai Raiders', team2: 'Mumbai Warriors', score1: 34, score2: 31,
    winner: 'Chennai Raiders', sport: 'kabaddi',
    kabaddi: { state: { teams: scores.map((score) => ({ score })) } },
  });
  const breakdown = [
    { touch: 15, bonus: 3, tackleBase: 7, superTackleExtra: 1, allOut: 8 },
    { touch: 14, bonus: 3, tackleBase: 7, superTackleExtra: 1, allOut: 6 },
  ];

  it('chips All-out, Raid and Tackle points with the category winner dotted', () => {
    const m = finishFromQuickResult(kabaddiResult(breakdown), { kind: 'goals', unit: 'point' });
    expect(m.chips).toEqual([
      { key: 'kabaddi-allout', label: 'All-out pts', score: '8–6', side: 'team1' },
      { key: 'kabaddi-raid', label: 'Raid points', score: '18–17', side: 'team1' },
      { key: 'kabaddi-tackle', label: 'Tackle points', score: '8–8', side: null },
    ]);
    expect(m.detail).toBe('Won by 3 points');
  });

  it('level chips carry no dot', () => {
    const chips = kabaddiBreakdownChips({ state: { teams: breakdown.map((score) => ({ score })) } }, 34, 31);
    expect(chips.find((c) => c.key === 'kabaddi-tackle').side).toBeNull();
  });

  it('shows no breakdown chips when only legacy technical points were kept', () => {
    const legacy = kabaddiResult([
      { touch: 0, bonus: 0, tackleBase: 0, superTackleExtra: 0, allOut: 0, technical: 12 },
      { touch: 0, bonus: 0, tackleBase: 0, superTackleExtra: 0, allOut: 0, technical: 10 },
    ]);
    expect(finishFromQuickResult(legacy, { kind: 'goals', unit: 'point' }).chips).toEqual([]);
  });

  it('shows no breakdown chips for goals matches without kabaddi data', () => {
    const m = finishFromQuickResult(
      { team1: 'A', team2: 'B', score1: 2, score2: 1, winner: 'A' }, { kind: 'goals', unit: 'goal' });
    expect(m.chips).toEqual([]);
  });
});
