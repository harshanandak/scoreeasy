// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  canonicalJson, dismissalOrderFor, kabaddiInteger, remainingClockTime, slotsForTeam, teamTotalFor,
} from './kabaddiShared.js';

describe('kabaddiShared primitives', () => {
  it('slots default to the seven club slots and honour an explicit count', () => {
    expect(slotsForTeam(1)).toEqual(['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7']);
    expect(slotsForTeam(0, 3)).toEqual(['A1', 'A2', 'A3']);
  });

  it('canonical form sorts object keys in code-unit order regardless of insertion order', () => {
    expect(JSON.stringify(canonicalJson({ b: 1, a: [{ z: 2, y: 3 }] })))
      .toBe(JSON.stringify({ a: [{ y: 3, z: 2 }], b: 1 }));
    expect(() => canonicalJson(Number.NaN)).toThrow(/JSON values only/);
  });

  it('totals and integers keep the engines\u2019 existing rules', () => {
    expect(teamTotalFor({ score: { touch: 2, bonus: 1, tackleBase: 0, superTackleExtra: 0, allOut: 2, technical: 0, defenderOut: 0 } })).toBe(5);
    expect(kabaddiInteger(3, 1)).toBe(true);
    expect(kabaddiInteger(0, 1)).toBe(false);
    expect(kabaddiInteger(1.5)).toBe(false);
  });

  it('dismissal order validates count, duplicates and active slots', () => {
    const state = { mat: [['A1', 'A2'], ['B1', 'B2', 'B3']] };
    expect(dismissalOrderFor(state, { count: 2 }, 1, 7)).toEqual(['B1', 'B2']);
    expect(dismissalOrderFor(state, { count: 2, outsInOrder: ['B3', 'B1'] }, 1, 7)).toEqual(['B3', 'B1']);
    expect(() => dismissalOrderFor(state, { count: 8 }, 1, 7)).toThrow(/1 to 7/);
    expect(() => dismissalOrderFor(state, { count: 2, outsInOrder: ['B1', 'B1'] }, 1, 7)).toThrow(/duplicate/);
    expect(() => dismissalOrderFor(state, { count: 1, outsInOrder: ['A1'] }, 1, 7)).toThrow(/must be active/);
  });

  it('clock reading never runs backwards and respects a paused anchor', () => {
    const running = { clock: { remainingAtAnchorMs: 60000, anchorMonotonicMs: 1000, running: true }, activeRaid: null };
    expect(remainingClockTime(running, 61000)).toBe(0);
    expect(() => remainingClockTime(running, 999)).toThrow(/backwards/);
    const paused = { clock: { remainingAtAnchorMs: 60000, anchorMonotonicMs: 1000, running: false }, activeRaid: null };
    expect(remainingClockTime(paused, 999999)).toBe(60000);
    expect(remainingClockTime({ clock: null, activeRaid: null }, 0)).toBeNull();
  });
});
