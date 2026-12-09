import { describe, expect, it } from 'vitest';
import {
  applyDelivery, applyRetire, atBowlerQuota, bowledOverNumbers, bowlerQuotaUsed, canBowl, changeBowler, createInnings, deriveInnings,
  editDelivery, makeDelivery, retiredBatters, undo,
} from './cricketEngine';
import { guidedCompletionReason, guidedRulesForMatch } from './cricketRules';

const rules = guidedRulesForMatch({ status: 'pending' }, {});
const play = (innings, fields = {}, format = rules) => applyDelivery(innings, makeDelivery(fields), format);

describe('cricket engine audit', () => {
  it.each([false, true])('uses the original ends on a catch, including the final ball of an over (%s)', finalBall => {
    let innings = createInnings();
    if (finalBall) for (let ball = 0; ball < 5; ball += 1) innings = play(innings);
    const caught = play(innings, { wicket: { type: 'caught', out: 'p1', incoming: 'p3', crossed: true } });
    expect(caught).toMatchObject(finalBall ? { striker: 'p2', nonStriker: 'p3' } : { striker: 'p3', nonStriker: 'p2' });
    expect(undo(caught)).toEqual(innings);
  });

  it('credits runs entered in the wicket sheet exactly once', () => {
    const innings = createInnings({ target: 2 });
    const wicket = { type: 'run-out', out: 'p1', completedRuns: 1, incoming: 'p3' };
    const next = play(innings, { wicket });
    const score = deriveInnings(next, rules);
    expect(next).toMatchObject({ striker: 'p2', nonStriker: 'p3', deliveries: [{ batsmanRuns: 1, wicket }] });
    expect(score).toMatchObject({ runs: 1, wkts: 1, batters: { p1: { R: 1 } } });
    expect(guidedCompletionReason(next, score, rules)).toBeNull();
    expect(deriveInnings(play(innings, { batsmanRuns: 1, wicket }), rules).runs).toBe(1);
  });

  it('does not count a run-out after a completed run has already won the chase and projects effective delivery fields', () => {
    const innings = createInnings({ target: 1 });
    const next = play(innings, { wicket: { type: 'run-out', out: 'p1', completedRuns: 2 } });
    const score = deriveInnings(next, rules);
    expect(score).toMatchObject({ runs: 1, wkts: 0, legalBalls: 1 });
    expect(next.deliveries[0]).toMatchObject({ batsmanRuns: 1, wicket: null });
    expect(guidedCompletionReason(next, score, rules)).toBe('chased');
    expect(undo(next)).toEqual(innings);
  });

  it('keeps the run-out when a short run leaves the chase below target', () => {
    const innings = createInnings({ target: 2 });
    const next = play(innings, {
      batsmanRuns: 2, shortRun: 1,
      wicket: { type: 'run-out', out: 'p1', completedRuns: 2, incoming: 'p3' },
    });
    const score = deriveInnings(next, rules);
    expect(score).toMatchObject({ runs: 1, wkts: 1, legalBalls: 1 });
    expect(guidedCompletionReason(next, score, rules)).toBeNull();
    expect(next.striker).toBe('p3');
  });

  it('does not deduct a short run twice when the corrected score reaches the target', () => {
    const innings = createInnings({ target: 2 });
    const wicket = { type: 'run-out', out: 'p1', completedRuns: 3 };
    const next = play(innings, { batsmanRuns: 3, shortRun: 1, wicket });
    expect(deriveInnings(next, rules)).toMatchObject({ runs: 2, wkts: 0 });
    expect(next.deliveries[0]).toMatchObject({ batsmanRuns: 2, shortRun: 0, wicket: null });
    expect(next.deliveries[0].rawDelivery).toMatchObject({ batsmanRuns: 3, shortRun: 1, wicket });
  });

  it('replays the full recorded delivery after an earlier run is removed and restores a wicket if no longer won', () => {
    const first = play(createInnings({ target: 2 }), { batsmanRuns: 1 });
    const wicket = { type: 'run-out', out: 'p2', completedRuns: 2, incoming: 'p3' };
    const finished = play(first, { batsmanRuns: 2, wicket });
    expect(deriveInnings(finished, rules)).toMatchObject({ runs: 2, wkts: 0 });
    expect(finished.deliveries[1]).toMatchObject({ batsmanRuns: 1, wicket: null });
    const replayed = editDelivery(finished, 0, { batsmanRuns: 0 }, rules);
    const score = deriveInnings(replayed, rules);
    expect(score).toMatchObject({ runs: 2, wkts: 0 });
    expect(score.batters.p1).toMatchObject({ R: 2, B: 2 });
    expect(guidedCompletionReason(replayed, score, rules)).toBe('chased');
    expect(replayed.deliveries[1]).toMatchObject({ batsmanRuns: 2, wicket: null });
    expect(replayed.deliveries[1].rawDelivery).toMatchObject({ batsmanRuns: 2, wicket });
    expect(replayed.deliveries[1].rawDelivery.striker).toBeUndefined();
    // Editing an earlier ball down below target must restore the run-out wicket cleanly.
    const chase4 = play(play(createInnings({ target: 4 }), { batsmanRuns: 3 }), { batsmanRuns: 2, wicket });
    expect(chase4.deliveries[1]).toMatchObject({ batsmanRuns: 1, wicket: null });
    const undoneWin = editDelivery(chase4, 0, { batsmanRuns: 1 }, rules);
    expect(deriveInnings(undoneWin, rules)).toMatchObject({ runs: 3, wkts: 1 });
    expect(undoneWin.deliveries[1]).toMatchObject({ batsmanRuns: 2, wicket });
  });

  it.each(['hit-twice', 'obstructing'])('allows %s on a free hit, but not a bowled dismissal on a no-ball', type => {
    const noBall = { extras: [{ type: 'no-ball', runs: 1 }] };
    const innings = createInnings();
    const freeHit = play(play(play(innings, noBall), { extras: [{ type: 'wide', runs: 1 }] }), noBall);
    expect(freeHit.freeHit).toBe(true);
    expect(play(freeHit, { wicket: { type, out: 'p1', incoming: 'p3' } }).freeHit).toBe(false);
    expect(() => play(innings, { ...noBall, wicket: { type: 'bowled', out: 'p1' } })).toThrow(/no-ball/i);
    expect(() => play(innings, { extras: [{ type: 'wide', runs: 1 }], wicket: { type: 'caught', out: 'p1' } })).toThrow(/wide/i);
  });

  it('applies consecutive-over eligibility to every bowler who took part in a split over', () => {
    let innings = createInnings();
    innings = play(innings, { extras: [{ type: 'wide', runs: 1 }] });
    innings = changeBowler(innings, 'b2');
    for (let ball = 0; ball < 6; ball += 1) innings = play(innings);
    expect(canBowl(innings, 'b1', rules)).toBe(false);
    expect(canBowl(innings, 'b2', rules)).toBe(false);
    expect(canBowl(innings, 'b3', rules)).toBe(true);
    innings = changeBowler(innings, 'b3');
    innings = play(innings);
    expect(canBowl(innings, 'b1', rules)).toBe(false);
    expect(canBowl(innings, 'b3', rules)).toBe(true);
  });

  it('counts a split over against both quotas without changing legal-ball figures', () => {
    const capped = { ...rules, maxOversPerBowler: 1, houseRules: { consecutiveOverAllowed: true } };
    let innings = play(createInnings(), {}, capped);
    innings = changeBowler(innings, 'b2');
    for (let ball = 0; ball < 5; ball += 1) innings = play(innings, {}, capped);
    expect(deriveInnings(innings, capped).bowlers.b1.O).toBe('0.1');
    expect(canBowl(innings, 'b1', capped)).toBe(false);
    expect(canBowl(innings, 'b2', capped)).toBe(false);
    expect(canBowl(innings, 'b3', capped)).toBe(true);
  });

  it('quota helpers agree with canBowl on split overs (#301)', () => {
    const capped = { ...rules, maxOversPerBowler: 1, houseRules: { consecutiveOverAllowed: true } };
    let innings = play(createInnings(), {}, capped);
    innings = changeBowler(innings, 'b2');
    for (let ball = 0; ball < 5; ball += 1) innings = play(innings, {}, capped);
    // Both split-over bowlers have used their one over, though neither bowled
    // a full legal over; the unused bowler has used none.
    expect(bowledOverNumbers(innings, 'b1', capped)).toEqual(new Set([0]));
    expect(bowlerQuotaUsed(innings, 'b1', capped)).toBe(1);
    expect(bowlerQuotaUsed(innings, 'b2', capped)).toBe(1);
    expect(bowlerQuotaUsed(innings, 'b3', capped)).toBe(0);
    expect(atBowlerQuota(innings, 'b1', capped)).toBe(true);
    expect(atBowlerQuota(innings, 'b2', capped)).toBe(true);
    expect(atBowlerQuota(innings, 'b3', capped)).toBe(false);
    // Mid-over, the current bowler has not yet spent the over in progress.
    let mid = play(createInnings(), {}, capped);
    expect(bowlerQuotaUsed(mid, 'b1', capped)).toBe(0);
    expect(atBowlerQuota(mid, 'b1', capped)).toBe(false);
    expect(canBowl(mid, 'b1', capped)).toBe(true);
    // No quota configured: never at quota.
    expect(atBowlerQuota(innings, 'b1', rules)).toBe(false);
  });

  it('keeps byes from an overthrow off the bowler and preserves a maiden', () => {
    let innings = play(createInnings(), { overthrow: { batRuns: 0, overthrowRuns: 4, reachedBoundary: true, offBatOrExtra: 'extra' } });
    for (let ball = 0; ball < 5; ball += 1) innings = play(innings);
    expect(deriveInnings(innings, rules)).toMatchObject({
      runs: 4, extrasBreakdown: { b: 4 }, bowlers: { b1: { R: 0, M: 1 } },
    });
  });

  it('keeps retirement during replay and does not offer a previously retired batter after dismissal', () => {
    let innings = play(createInnings(), { batsmanRuns: 2 });
    innings = applyRetire(innings, { batter: 'p1', mode: 'hurt', incoming: 'p3' }, rules);
    const { diff: _diff, ...replayed } = editDelivery(innings, 0, { batsmanRuns: 4 }, rules);
    expect(replayed.striker).toBe('p3');
    expect(retiredBatters(replayed)).toEqual([{ batter: 'p1', mode: 'hurt' }]);
    const resumed = play(replayed, { wicket: { type: 'bowled', out: 'p3', incoming: 'p1' } });
    const dismissed = play(resumed, { wicket: { type: 'bowled', out: 'p1', incoming: 'p4' } });
    expect(retiredBatters(dismissed)).toEqual([]);
    expect(undo(dismissed)).toEqual(resumed);
  });

  it('completes a chase on an illegal extra without advancing the over', () => {
    const innings = play(createInnings({ target: 1 }), { extras: [{ type: 'wide', runs: 1 }] });
    const score = deriveInnings(innings, rules);
    expect(score.legalBalls).toBe(0);
    expect(guidedCompletionReason(innings, score, rules)).toBe('chased');
  });

  it('keeps the original catch and run-out behavior for drafts already frozen on version 1', () => {
    const legacy = guidedRulesForMatch({ cricketRules: { ...rules, rulesVersion: 1 } }, {});
    const innings = createInnings();
    expect(play(innings, { wicket: { type: 'caught', out: 'p1', crossed: true, incoming: 'p3' } }, legacy).striker).toBe('p2');
    expect(deriveInnings(play(innings, { wicket: { type: 'run-out', out: 'p1', completedRuns: 1 } }, legacy), legacy).runs).toBe(0);
  });
});
