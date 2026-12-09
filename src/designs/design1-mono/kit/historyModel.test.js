import { describe, expect, it } from 'vitest';
import { formatShortDate } from './dates';
import { displayScore, groupByMonth, latestMonthSummary, monthLabel, quickMatchScore, resolveEntryWinner, sportCounts, UNDATED, winnerSide } from './historyModel';

const at = (y, m, d) => new Date(y, m - 1, d, 12).toISOString();
const NOW = new Date(2026, 9, 23, 12).getTime();
const entry = (id, sport, date, extra = {}) => ({ id, sport, sportName: sport[0].toUpperCase() + sport.slice(1), date, ...extra });

describe('historyModel', () => {
  const entries = [
    entry('1', 'volleyball', at(2026, 10, 22)),
    entry('2', 'cricket', at(2026, 10, 20)),
    entry('3', 'volleyball', at(2026, 10, 2)),
    entry('4', 'football', at(2026, 9, 30)),
    entry('5', 'hockey', null),
  ];

  it('summarises the newest month: total equals the sum of its per-sport counts', () => {
    const summary = latestMonthSummary(entries, NOW);
    expect(summary.label).toBe('October');
    expect(summary.total).toBe(3);
    expect(summary.sports.map((s) => [s.id, s.count])).toEqual([['volleyball', 2], ['cricket', 1]]);
    expect(summary.sports.reduce((sum, s) => sum + s.count, 0)).toBe(summary.total);
  });

  it('picks the newest month by date, whatever order the list is sorted in', () => {
    expect(latestMonthSummary([...entries].reverse(), NOW).label).toBe('October');
  });

  it('returns no summary when nothing is dated', () => {
    expect(latestMonthSummary([entry('x', 'tennis', null)], NOW)).toBeNull();
    expect(latestMonthSummary([], NOW)).toBeNull();
  });

  it('groups rows by month in list order, and the newest group matches the summary', () => {
    const groups = groupByMonth(entries, NOW);
    expect(groups.map((g) => [g.label, g.entries.length])).toEqual([['October', 3], ['September', 1], ['Undated', 1]]);
    expect(groups[0].entries.length).toBe(latestMonthSummary(entries, NOW).total);
    expect(groups[2].key).toBe(UNDATED);
  });

  it('names other years in full', () => {
    expect(monthLabel('2025-12', NOW)).toBe('December 2025');
    expect(monthLabel('2026-01', NOW)).toBe('January');
  });

  it('counts entries without a sport as Custom', () => {
    expect(sportCounts([{ id: 'l', sportName: 'Custom' }])).toEqual([{ id: 'custom', name: 'Custom', count: 1 }]);
  });

  it('only re-punctuates scores, never changes a number', () => {
    expect(displayScore('25 - 22')).toBe('25–22');
    expect(displayScore('164/6 vs 158/9')).toBe('164/6–158/9');
    expect(displayScore('21 - 18 - 9')).toBe('21–18–9');
    expect(displayScore(undefined)).toBe('--');
  });

  it('marks the winning side, and none for draws, ties or unknown winners', () => {
    expect(winnerSide({ team1: 'A', team2: 'B', winner: 'A' })).toBe('a');
    expect(winnerSide({ team1: 'A', team2: 'B', winner: 'B' })).toBe('b');
    expect(winnerSide({ team1: 'A', team2: 'B', winner: 'Draw' })).toBeNull();
    expect(winnerSide({ team1: 'A', team2: 'B', winner: 'tie' })).toBeNull();
    expect(winnerSide({ team1: 'A', team2: 'B', winner: 'C' })).toBeNull();
    expect(winnerSide({ team1: 'Same', team2: 'Same', winner: 'Same' })).toBeNull();
  });

  it('resolves one winner for every source: tokens normalize, names pass, score fills a missing winner', () => {
    expect(resolveEntryWinner({ team1: 'A', team2: 'B', winner: 'draw' })).toBe('Draw');
    expect(resolveEntryWinner({ team1: 'A', team2: 'B', winner: 'TIE' })).toBe('Tie');
    expect(resolveEntryWinner({ team1: 'A', team2: 'B', winner: 'B' })).toBe('B');
    // No stored winner (older or account records): the score decides, never a blank — except cricket
    // where aggregate runs cannot distinguish a drawn Test match from a win.
    expect(resolveEntryWinner({ team1: 'A', team2: 'B', score: '25 - 22' })).toBe('A');
    expect(resolveEntryWinner({ sport: 'cricket', team1: 'A', team2: 'B', score: '420 - 310' })).toBeNull();
    expect(resolveEntryWinner({ sport: 'cricket', team1: 'A', team2: 'B', winner: 'A', score: '164/6 vs 158/9' })).toBe('A');
    expect(resolveEntryWinner({ team1: 'A', team2: 'B', score: '2 - 2' })).toBe('Draw');
    expect(resolveEntryWinner({ team1: 'A', team2: 'B', score1: 1, score2: 3 })).toBe('B');
    expect(resolveEntryWinner({ team1: 'A', team2: 'B' })).toBeNull();
    // A stored winner always beats the score, and abandoned entries have none.
    expect(resolveEntryWinner({ team1: 'A', team2: 'B', winner: 'B', score: '25 - 22' })).toBe('B');
    expect(resolveEntryWinner({ team1: 'A', team2: 'B', winner: 'A', score: '25 - 22', resultType: 'abandoned' })).toBeNull();
    // The bold side follows the same resolver, so rows and details agree.
    expect(winnerSide({ team1: 'A', team2: 'B', score: '25 - 22' })).toBe('a');
    expect(winnerSide({ team1: 'A', team2: 'B', score: '2 - 2' })).toBeNull();
  });
});

describe('quickMatchScore', () => {
  it('lists a finished quick match the way History always has', () => {
    expect(displayScore(quickMatchScore({ score1: 3, score2: 1 }))).toBe('3–1');
    expect(displayScore(quickMatchScore({ score1: 164, score2: 158, team1Score: { runs: 164, wickets: 6 }, team2Score: { runs: 158, wickets: 9 } }))).toBe('164/6–158/9');
    expect(displayScore(quickMatchScore({ score1: 120, score2: 98, innings: [{ teamId: 'team1', runs: 120 }], team1Score: { runs: 1, wickets: 1 }, team2Score: { runs: 1, wickets: 1 } }))).toBe('120–98');
    expect(displayScore(quickMatchScore({}))).toBe('0–0');
  });

  it('formatShortDate returns -- for null, undefined, empty, or invalid dates', () => {
    expect(formatShortDate(null)).toBe('--');
    expect(formatShortDate(undefined)).toBe('--');
    expect(formatShortDate('')).toBe('--');
    expect(formatShortDate('not-a-date')).toBe('--');
    expect(formatShortDate(at(2026, 5, 18))).toBe('18.05.26');
  });
});
