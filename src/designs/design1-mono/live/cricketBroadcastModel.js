// Public cricket watch model. Every value here is parsed or derived from the
// getByToken snapshot; fields the snapshot does not publish stay null so the UI
// can hide them instead of inventing them.

function oversToBalls(text) {
  // Test cricket publishes "12.3 ov"; quick cricket publishes bare "12.3" (ballsToOvers).
  const match = /^(\d+)(?:\.(\d))?(?:\s*\/\s*(\d+))?(?:\s*ov)?$/.exec(text.trim());
  if (!match) return { balls: null, totalOvers: null };
  const overs = Number(match[1]);
  const extraBalls = match[2] ? Number(match[2]) : 0;
  return {
    balls: overs * 6 + extraBalls,
    totalOvers: match[3] ? Number(match[3]) : null,
  };
}

function sideForName(name, names) {
  const matches = ['A', 'B'].filter((side) => {
    const full = names[side] || '';
    return name === full || name === full.slice(0, 18) || name === full.slice(0, 20);
  });
  return matches.length === 1 ? matches[0] : null;
}

/**
 * Parse the whitelisted cricket snapshot. `periodLabel` is the only public field
 * carrying wickets and overs today; player, partnership and delivery detail are
 * deliberately absent until a future privacy-reviewed snapshot publishes them.
 */
export function cricketBroadcastModel(snapshot, meta) {
  const names = { A: meta?.teamA?.name || 'Team A', B: meta?.teamB?.name || 'Team B' };
  const line = snapshot.periodLabel || '';
  const parsed = /^(.*?)\s+(\d+)\/(\d+)\s+\(([^)]+)\)(?:\s*·\s*Target\s+(\d+))?$/.exec(line);
  if (!parsed) {
    return {
      complete: false,
      battingSide: null,
      battingName: null,
      innings: snapshot.currentUnit ?? null,
      runs: null,
      wickets: null,
      balls: null,
      oversText: null,
      totalOvers: null,
      crr: null,
      target: null,
      needed: null,
      ballsLeft: null,
      rrr: null,
      chasePercent: null,
      oppositionSide: null,
      oppositionName: null,
      oppositionRuns: null,
      oppositionYetToBat: false,
      players: null,
      partnership: null,
      over: null,
    };
  }

  const [, battingName, runsText, wicketsText, oversText, targetText] = parsed;
  const battingSide = sideForName(battingName, names);
  const oppositionSide = battingSide ? (battingSide === 'A' ? 'B' : 'A') : null;
  const runs = Number(runsText);
  const wickets = Number(wicketsText);
  const { balls, totalOvers } = oversToBalls(oversText);
  const target = targetText ? Number(targetText) : null;
  // A finished chase (won, lost, abandoned) needs nothing more; keep score and target only.
  const needed = target === null || target - runs <= 0 || snapshot.status === 'final' ? null : target - runs;
  const ballsLeft = totalOvers === null || balls === null ? null : Math.max(0, totalOvers * 6 - balls);
  const oppositionRuns = oppositionSide ? snapshot[`points${oppositionSide}`] : null;

  return {
    complete: true,
    battingSide,
    battingName,
    innings: snapshot.currentUnit ?? null,
    runs,
    wickets,
    balls,
    oversText: balls !== null && !/ov$/.test(oversText.trim()) ? `${oversText.trim()} ov` : oversText.trim(),
    totalOvers,
    crr: balls ? (runs * 6) / balls : null,
    target,
    needed,
    ballsLeft,
    rrr: needed !== null && ballsLeft ? (needed * 6) / ballsLeft : null,
    chasePercent: target ? Math.min(100, Math.max(0, (runs / target) * 100)) : null,
    oppositionSide,
    oppositionName: oppositionSide ? names[oppositionSide] : null,
    oppositionRuns,
    oppositionYetToBat: oppositionSide !== null && snapshot.currentUnit === 1 && oppositionRuns === 0,
    players: null,
    partnership: null,
    over: null,
  };
}
