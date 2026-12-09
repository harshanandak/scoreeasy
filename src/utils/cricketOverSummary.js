// Shared "this over" derivation for every cricket scorer dialect (quick,
// limited-overs tournament, Test, Super Over). Deliveries are the flat
// per-ball entries the scorers already record:
//   { type: 'runs', value } | { type: 'wicket' } |
//   { type: 'extra', extraType: 'wide'|'noBall'|'bye'|'legBye', value? }
// Wides/no-balls are not legal balls; byes/leg-byes are. The summary chunks
// deliveries into overs by legal-ball count: at an over boundary (cur empty
// after 6 legal balls) it keeps showing the just-completed over with all
// slots filled, and legalInOver (not pips.length) drives the empty slots so
// extras never shrink them.

// CrickHeroes-style "this over" summary, derived from the per-delivery log.
export function summariseOver(deliveries, ballsPerOver = 6) {
  const extraLabel = { wide: 'Wd', noBall: 'Nb', bye: 'B', legBye: 'Lb' };
  let cur = [];
  let last = [];
  let curRuns = 0;
  let lastRuns = 0;
  let legal = 0;
  let completedOvers = 0;
  for (const d of deliveries) {
    let pip;
    let runs = 0;
    if (d.type === 'wicket') {
      pip = { label: 'W', kind: 'wicket' };
    } else if (d.type === 'extra') {
      pip = { label: extraLabel[d.extraType] || 'Ex', kind: 'extra' };
      runs = typeof d.value === 'number' ? d.value : 1;
    } else {
      runs = Number(d.value) || 0;
      pip = { label: String(runs), kind: runs === 4 ? 'four' : runs === 6 ? 'six' : 'run' };
    }
    cur.push(pip);
    curRuns += runs;
    const isLegal = d.type === 'runs' || d.type === 'wicket' || (d.type === 'extra' && (d.extraType === 'bye' || d.extraType === 'legBye'));
    if (isLegal) {
      legal += 1;
      if (legal === ballsPerOver) {
        last = cur;
        lastRuns = curRuns;
        cur = [];
        curRuns = 0;
        legal = 0;
        completedOvers += 1;
      }
    }
  }
  const showingCompleted = cur.length === 0 && last.length > 0;
  return {
    pips: showingCompleted ? last : cur,
    runs: showingCompleted ? lastRuns : curRuns,
    overNumber: showingCompleted ? completedOvers : completedOvers + 1,
    legalInOver: showingCompleted ? ballsPerOver : legal,
    lastEntry: deliveries.length > 0 ? deliveries[deliveries.length - 1] : null,
  };
}

// Truthful over number for a live innings even when a legacy/resumed draft has
// only a trailing slice of ballLog: at an exact over boundary, show the just-
// completed over only while the strip holds those 6 legal balls (never after a
// wide/no-ball has already started the next over).
export function resolveOverNumber(totalLegalBalls, overSummary, ballsPerOver = 6) {
  if (
    totalLegalBalls > 0 &&
    totalLegalBalls % ballsPerOver === 0 &&
    overSummary.legalInOver === ballsPerOver
  ) {
    return totalLegalBalls / ballsPerOver;
  }
  return Math.floor(totalLegalBalls / ballsPerOver) + 1;
}
