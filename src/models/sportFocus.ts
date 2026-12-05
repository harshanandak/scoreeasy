// Score Easy's game focus — the ONE place sport order lives.
//
// Source: docs/plans/2026-07-20-icp-games/adjusted-plan.md §A (ICP tiers +
// registry decisions). Every sport picker reads its order through
// getSportsList() / getSportsByCategory() in sportRegistry, which sort by
// these lists — never re-declare an order on a screen.
//
// Ids listed here but not (yet) registered are skipped by the registry helpers,
// so a sport lands in its planned slot the moment it is registered.

import type { SportId } from './sportRegistry';

export type FocusedSportId = SportId | 'throwball' | 'khokho';

/** Tier-0 — the priority set, India-first order (plan §A). */
export const PRIORITY_SPORT_IDS: FocusedSportId[] = [
  'cricket',
  'kabaddi',
  'volleyball',
  'badminton',
  'football',
  'basketball',
  'throwball', // not registered yet — rules need sign-off (see the PR notes)
  'khokho', // not registered yet — needs a raid/innings engine
];

/** Kept-but-later — registered on their current engine, listed after Tier-0. */
export const LATER_SPORT_IDS: SportId[] = ['tennis', 'tabletennis', 'hockey'];

export const SPORT_ORDER = [...PRIORITY_SPORT_IDS, ...LATER_SPORT_IDS];

export const PRIORITY_GROUP_LABEL = 'Popular';
export const LATER_GROUP_LABEL = 'More sports';
