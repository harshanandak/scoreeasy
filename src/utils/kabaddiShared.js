// Pure primitives shared by the current engine (kabaddiEngine.js, rectangular-v2) and the
// frozen legacy engine (kabaddiLegacyEngine.js, club-rectangular-v1). Only helpers whose
// behaviour is identical in both versions live here: the shared constants, JSON cloning and
// canonical form, the journal snapshot/copy step, effect bookkeeping, dismissal ordering and
// clock reading. Version-specific validation and scoring (rules shapes, eligibility,
// all-out points, undo) stay in each engine, so v1 saved snapshots keep their exact meaning.

export const KABADDI_CATEGORIES = ['touch', 'bonus', 'tackleBase', 'superTackleExtra', 'allOut', 'technical', 'defenderOut'];
export const KABADDI_PHASES = ['ready', 'playing', 'paused', 'halfPending', 'halfTime', 'fullPending', 'finishReview', 'finished'];
export const KABADDI_PLAYING_PHASES = ['playing', 'halfPending', 'fullPending'];
export const KABADDI_OUTCOMES = ['touch', 'bonus', 'tackled', 'selfOut', 'empty', 'defenderOut', 'mixed', 'technical'];

export const kabaddiCheck = (condition, message) => { if (!condition) throw new Error(`Kabaddi: ${message}`); };
export const cloneJson = (value) => JSON.parse(JSON.stringify(value));
export const kabaddiInteger = (value, min = 0) => Number.isSafeInteger(value) && value >= min;
export const isKabaddiTeam = (value) => value === 0 || value === 1;
export const slotsForTeam = (team, count = 7) => Array.from({ length: count }, (_, i) => `${team === 0 ? 'A' : 'B'}${i + 1}`);

/** Sum score categories; there is no independent display score to drift. */
export function teamTotalFor(team, categories = KABADDI_CATEGORIES) {
  return categories.reduce((sum, category) => sum + team.score[category], 0);
}

// Code-unit order, not locale order: the canonical form must be identical on every device.
const byCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export function canonicalJson(value) {
  if (Array.isArray(value)) return value.map(canonicalJson);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort(byCodeUnit).map((key) => [key, canonicalJson(value[key])]));
  kabaddiCheck(value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value), 'event must contain JSON values only');
  return value;
}

/** The game part of a state, deep-cloned without its journal history. */
export function snapshotGame(state) {
  const { events, revision, ...game } = state;
  return cloneJson(game);
}

/** Keep the immutable journal by reference; never recursively clone match history. */
export function copyGameState(state) {
  return { ...snapshotGame(state), events: state.events, revision: state.revision };
}

export function requireRefereeReason(reason) {
  kabaddiCheck(typeof reason === 'string' && reason.trim(), 'referee reason is required');
}

export function newRaidEffects() {
  return { awards: [], lost: [[], []], revived: [[], []], allOut: [], ordered: [] };
}

export function awardPoints(state, effects, team, category, points) {
  state.teams[team].score[category] += points;
  const effect = { kind: 'award', team, category, points };
  effects.awards.push(effect);
  effects.ordered.push(effect);
}

/** The ordered dismissal slots for a touch/out event, validated against the active mat. */
export function dismissalOrderFor(state, event, defender, maxCount) {
  kabaddiCheck(kabaddiInteger(event.count, 1) && event.count <= maxCount, `touch/out count must be an integer from 1 to ${maxCount}`);
  kabaddiCheck(event.count <= state.mat[defender].length, 'count exceeds active defenders');
  const order = event.outsInOrder ?? state.mat[defender].slice(0, event.count);
  kabaddiCheck(Array.isArray(order) && order.length === event.count, 'dismissal order must match count');
  kabaddiCheck(new Set(order).size === order.length, 'duplicate dismissal');
  kabaddiCheck(order.every((slot) => state.mat[defender].includes(slot)), 'dismissed defender must be active');
  return order;
}

/** atMs is caller-supplied monotonic time. Reading expiry never resolves a raid. */
export function remainingClockTime(state, atMs, which = 'half') {
  kabaddiCheck(Number.isFinite(atMs), 'atMs must be finite');
  kabaddiCheck(['half', 'raid'].includes(which), 'unknown clock');
  const clock = which === 'raid' ? state.activeRaid?.raidClock : state.clock;
  if (!clock) return null;
  kabaddiCheck(!clock.running || atMs >= clock.anchorMonotonicMs, 'clock cannot run backwards');
  return Math.max(0, clock.remainingAtAnchorMs - (clock.running ? Math.floor(atMs - clock.anchorMonotonicMs) : 0));
}
