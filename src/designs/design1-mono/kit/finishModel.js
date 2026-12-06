import { isAbandoned, ABANDONED_LABEL } from '../../../utils/matchOutcome';
// Finish (Kit S3, plan 2026-10-22 §9): one display model for every result screen, built from what
// the engines persisted. Pure, so each sport's truth is unit-tested away from the DOM. It never
// decides a sport rule itself: winners come from the persisted scores, cricket margins from
// cricketCalculations, set winners from the sets as stored.
import { ballsToOvers, getCricketFormat, getLimitedOversResult, getTestMatchCompletion, getTotalBalls } from '../../../utils/cricketCalculations';
import { deriveInnings } from '../../../utils/cricketEngine';
import { cricketScorePair } from '../../../utils/cricketScoreFormat';
import { getFormatLabel } from './cricketFixture';

const DASH = '–';

const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * @typedef {object} FinishModel
 * @property {'win' | 'draw' | 'none'} outcome  win: one winner card; draw/none: no winner card
 * @property {'team1' | 'team2' | null} winnerSide
 * @property {string} headline   the winner's name, or "Match drawn" / "Match tied" / "Match abandoned"
 * @property {string | null} detail  one line under the name ("Took the last set 25–23", "Won by 3 wickets")
 * @property {{name: string, score: string, unit: string | null}} team1
 * @property {{name: string, score: string, unit: string | null}} team2
 * @property {Array<{key: string, label: string, score: string, side: 'team1' | 'team2' | null}>} chips
 *   per-set chips in board order (team 1 first), exactly as the board recorded them
 * @property {string} ariaSummary  one spoken sentence
 */

// A set as the board stored it: points (volleyball, badminton) or games (tennis), plus a tennis
// tiebreak decided on its points when the games are level.
function setChip(set, index) {
  const a = num(set.score1 ?? set.games1);
  const b = num(set.score2 ?? set.games2);
  let side = null;
  if (a !== b) side = a > b ? 'team1' : 'team2';
  else if (set.isTiebreak && num(set.tiebreakPoints1) !== num(set.tiebreakPoints2)) {
    side = num(set.tiebreakPoints1) > num(set.tiebreakPoints2) ? 'team1' : 'team2';
  }
  const tiebreak = set.isTiebreak && (set.tiebreakPoints1 != null || set.tiebreakPoints2 != null)
    ? ` (${num(set.tiebreakPoints1)}${DASH}${num(set.tiebreakPoints2)})`
    : '';
  return { key: `set-${index + 1}`, label: `Set ${index + 1}`, score: `${a}${DASH}${b}${tiebreak}`, side, a, b };
}

/** Sets that were played: completed, or with a score on them (a manual Finish mid-set). */
export function setChips(sets) {
  if (!Array.isArray(sets)) return [];
  return sets
    .map((set, index) => (set ? setChip(set, index) : null))
    .filter((chip, index) => chip && (sets[index].completed || chip.a > 0 || chip.b > 0))
    .map(({ key, label, score, side }) => ({ key, label, score, side }));
}

function lastSetLine(sets, winnerSide) {
  const played = Array.isArray(sets) ? sets.filter((s) => s && s.completed !== false) : [];
  const last = played[played.length - 1];
  if (!last) return null;
  const chip = setChip(last, 0);
  if (chip.side !== winnerSide) return null;
  // Games only: a tiebreak's points are on its set chip, and the line stays one phrase at 360.
  const [w, l] = winnerSide === 'team1' ? [chip.a, chip.b] : [chip.b, chip.a];
  return `Took the last set ${w}${DASH}${l}`;
}

function summary(model) {
  const { team1, team2 } = model;
  const scores = `${team1.name} ${team1.score}, ${team2.name} ${team2.score}.`;
  if (model.outcome !== 'win') return `${model.headline}. ${scores}`;
  return `${model.headline} won${model.detail ? `. ${model.detail}` : ''}. ${scores}`;
}

// ---- cricket summary chips (Kit Craft finish, 2026-12-06): Format, Target, the chase time and,
// when the persisted innings carry per-ball stats, each side's top bat and the best bowling.
// Everything comes from persisted data; nothing is fabricated, so a match without that data
// ships Format, Target and the chase time only. ----
function firstInningsRuns({ t1, t2, battingOrder, team1Id, team2Id }) {
  if (Array.isArray(battingOrder) && battingOrder.length > 0) {
    const first = battingOrder[0];
    if (first === team1Id) return num(t1?.runs);
    if (first === team2Id) return num(t2?.runs);
  }
  return num(t1?.runs);
}

function ballsLeftChip({ t1, t2, battingOrder, team1Id, team2Id, format }) {
  let total = null;
  try {
    const balls = getTotalBalls(format);
    total = Number.isFinite(balls) ? balls : null;
  } catch { total = null; }
  if (total == null) return null;
  const firstIsTeam1 = !(Array.isArray(battingOrder) && battingOrder.length > 0) || battingOrder[0] === team1Id;
  const chase = firstIsTeam1 ? t2 : t1;
  // No persisted balls on the chase means unknown, never zero (which would print "Balls
  // left <total>" as if the chasers faced nothing).
  if (chase?.balls == null || !Number.isFinite(Number(chase.balls))) return null;
  const left = total - Number(chase.balls);
  return left >= 0 ? left : null;
}

// Which side batted an innings: the stored team id wins, else the batting order by position.
function inningsSide(inn, index, { team1Id, team2Id, battingOrder }) {
  if (inn?.teamId === team1Id) return 'team1';
  if (inn?.teamId === team2Id) return 'team2';
  if (Array.isArray(battingOrder) && battingOrder[index] !== undefined) {
    if (battingOrder[index] === team1Id) return 'team1';
    if (battingOrder[index] === team2Id) return 'team2';
  }
  return null;
}

function cricketPerformerChips(inningsEntries, { team1Id, team2Id, battingOrder, name1, name2 }) {
  // Map by the ORIGINAL innings position: filtering first would shift a second innings
  // (e.g. guidedInnings [null, final]) onto battingOrder[0] and attribute it wrongly.
  const indexed = (Array.isArray(inningsEntries) ? inningsEntries : [])
    .map((inn, originalIndex) => ({ inn, originalIndex }))
    .filter(({ inn }) => inn && Array.isArray(inn.deliveries) && inn.deliveries.length > 0);
  if (indexed.length === 0) return [];
  const names = { team1: name1, team2: name2 };
  const best = { team1: null, team2: null };
  let bestBowling = null;
  for (const { inn, originalIndex } of indexed) {
    const side = inningsSide(inn, originalIndex, { team1Id, team2Id, battingOrder });
    if (!side) continue;
    const other = side === 'team1' ? 'team2' : 'team1';
    let folded = null;
    try {
      folded = deriveInnings(inn, { ballsPerOver: 6 });
    } catch { folded = null; }
    if (!folded) continue;
    for (const [id, bat] of Object.entries(folded.batters || {})) {
      const candidate = { name: String(id), runs: num(bat.R), balls: num(bat.B), out: bat.out !== false };
      const current = best[side];
      if (!current || candidate.runs > current.runs
        || (candidate.runs === current.runs && candidate.balls < current.balls)) {
        best[side] = candidate;
      }
    }
    for (const [id, bowl] of Object.entries(folded.bowlers || {})) {
      const candidate = { name: String(id), wickets: num(bowl.W), runs: num(bowl.R), side: other };
      if (!bestBowling || candidate.wickets > bestBowling.wickets
        || (candidate.wickets === bestBowling.wickets && candidate.runs < bestBowling.runs)) {
        bestBowling = candidate;
      }
    }
  }
  const chips = [];
  for (const side of ['team1', 'team2']) {
    const top = best[side];
    if (!top || top.runs <= 0) continue;
    chips.push({
      key: `top-bat-${side}`,
      label: `${names[side]} top bat`,
      score: `${top.name} ${top.runs}${top.out ? '' : '*'} (${top.balls})`,
      side,
    });
  }
  if (bestBowling && bestBowling.wickets > 0) {
    chips.push({
      key: 'best-bowling',
      label: 'Best bowling',
      score: `${bestBowling.name} ${bestBowling.wickets}/${bestBowling.runs}`,
      side: bestBowling.side,
    });
  }
  return chips;
}

function cricketSummaryChips({ t1, t2, format, battingOrder, team1Id, team2Id, name1, name2, inningsEntries, winnerSide }) {
  const chips = [];
  const formatName = getFormatLabel(format);
  const overs = num(format?.overs);
  chips.push({
    key: 'format',
    label: 'Format',
    score: format?.preset && formatName !== 'Custom' ? `${formatName}${overs > 0 ? ` · ${overs} ov` : ''}` : formatName,
    side: null,
  });
  const target = firstInningsRuns({ t1, t2, battingOrder, team1Id, team2Id }) + 1;
  chips.push({ key: 'target', label: 'Target', score: String(target), side: null });
  // Balls left is a chase stat: only the side batting second can leave balls unbowled.
  const chaseSide = Array.isArray(battingOrder) && battingOrder.length > 0
    ? (battingOrder[1] === team1Id ? 'team1' : 'team2')
    : 'team2';
  const left = winnerSide === chaseSide
    ? ballsLeftChip({ t1, t2, battingOrder, team1Id, team2Id, format })
    : null;
  const performers = cricketPerformerChips(inningsEntries, { team1Id, team2Id, battingOrder, name1, name2 });
  if (performers.length === 0 && left != null) {
    chips.push({ key: 'balls-left', label: 'Balls left', score: String(left), side: null });
  }
  return { chips, ballsLeft: left, performers };
}

function withCricketDetail(detail, { ballsLeft, winnerIsChase }) {
  // A non-breaking space (built from its char code so it stays visible in every editor)
  // before the middot keeps the separator attached to the margin, so a wrap never strands
  // the balls-left clause at the start of a line.
  const NBSP = String.fromCharCode(160);
  if (detail && ballsLeft != null && ballsLeft > 0 && winnerIsChase) {
    return detail + NBSP + '· ' + ballsLeft + ' balls left';
  }
  return detail;
}

// ---- kabaddi breakdown chips (Kit Craft finish, 2026-12-06): All-out pts, Raid points and
// Tackle points per side, each dotted by the side that won the category (level on a tie).
// The breakdown is already points (all-outs are awarded the rules' all-out value), so a
// persisted breakdown with no scored categories beside a nonzero total means the record only
// kept legacy technical points — then no chip is honest. ----
function kabaddiBreakdownOf(source) {  const fromState = (state) => {
    const teams = state?.teams;
    if (!Array.isArray(teams) || teams.length < 2) return null;
    const categories = teams.slice(0, 2).map((team) => team?.score);
    if (categories.some((score) => !score)) return null;
    return {
      raid: [num(categories[0].touch) + num(categories[0].bonus), num(categories[1].touch) + num(categories[1].bonus)],
      tackle: [num(categories[0].tackleBase) + num(categories[0].superTackleExtra),
        num(categories[1].tackleBase) + num(categories[1].superTackleExtra)],
      allout: [num(categories[0].allOut), num(categories[1].allOut)],
    };
  };
  const fromRows = (rows) => {
    if (!Array.isArray(rows) || rows.length < 2) return null;
    const [a, b] = rows;
    if (!a || !b || a.raid == null || b.raid == null) return null;
    return {
      raid: [num(a.raid), num(b.raid)],
      tackle: [num(a.tackle), num(b.tackle)],
      allout: [num(a.allOut ?? a.allout), num(b.allOut ?? b.allout)],
    };
  };
  if (!source || typeof source !== 'object') return null;
  return fromState(source.kabaddi?.state)
    || fromState(source.state)
    || fromRows(source.breakdown)
    || fromRows(source.kabaddiBreakdown)
    || null;
}

export function kabaddiBreakdownChips(source, total1, total2) {
  const breakdown = kabaddiBreakdownOf(source);
  if (!breakdown) return [];
  const scored = [...breakdown.raid, ...breakdown.tackle, ...breakdown.allout].reduce((sum, n) => sum + n, 0);
  // Categories all zero beside a nonzero total: the record kept only legacy technical points.
  if (scored <= 0 && (num(total1) > 0 || num(total2) > 0)) return [];
  if (scored <= 0) return [];
  const sideOf = (a, b) => (a > b ? 'team1' : b > a ? 'team2' : null);
  const rows = [
    { key: 'kabaddi-allout', label: 'All-out pts', values: breakdown.allout },
    { key: 'kabaddi-raid', label: 'Raid points', values: breakdown.raid },
    { key: 'kabaddi-tackle', label: 'Tackle points', values: breakdown.tackle },
  ];
  return rows.map(({ key, label, values }) => ({
    key,
    label,
    score: `${values[0]}${DASH}${values[1]}`,
    side: sideOf(values[0], values[1]),
  }));
}

function finish(model) {
  return { ...model, ariaSummary: summary(model) };
}

function drawHeadline(winner) {
  if (winner === 'Tie' || winner === 'tie') return 'Match tied';
  return 'Match drawn';
}

/**
 * Wickets that bowl a quick-match side out, from its saved format (players per side,
 * last man stands). The scorer and every rebuilt result must use this one rule.
 * @param {{players?: number, lastManStands?: boolean} | null | undefined} format
 * @returns {number}
 */
export function quickCricketMaxWickets(format) {
  const players = format?.players || 6;
  return format?.lastManStands ? players : players - 1;
}

/**
 * A quick match's saved result (MonoQuickMatch `finalizeMatch` entry).
 * @param {object} result  team1/team2 names, score1/score2 (sets won, points or goals), sets[],
 *   team1Score/team2Score for cricket, winner (a name, 'Draw' or 'Tie')
 * @param {{kind: 'sets' | 'goals' | 'cricket', unit?: string, maxWickets?: number}} options
 *   unit: the sport's scoring unit for a goals margin ('goal', 'point');
 *   maxWickets: the quick scorer's all-out count (team 1 always bats first in a quick match)
 * @returns {FinishModel}
 */
export function finishFromQuickResult(result, options = {}) {
  const model = finishFromQuickResultBase(result, options);
  if (!isAbandoned(result)) return model;
  return finish({ ...model, outcome: 'none', winnerSide: null, headline: ABANDONED_LABEL,
    detail: null, chips: model.chips.map(chip => ({ ...chip, side: null })) });
}

function finishFromQuickResultBase(result, { kind, unit = 'point', maxWickets = 10 } = {}) {
  const r = result || {};
  const name1 = r.team1 || r.team1Name || 'Team 1';
  const name2 = r.team2 || r.team2Name || 'Team 2';

  if (kind === 'cricket' && r.format?.totalInnings === 4 && Array.isArray(r.innings)) {
    const scores = cricketScorePair(r);
    const teamScore = (teamId, name) => ({
      name,
      score: scores[teamId === r.team1Id ? 0 : 1],
      unit: 'innings',
    });
    const team1 = teamScore(r.team1Id, name1);
    const team2 = teamScore(r.team2Id, name2);
    const nonTeamWinner = String(r.winner || '').toLowerCase();
    const verdict = getTestMatchCompletion(r.innings, r.currentInningsIndex ?? r.innings.length - 1,
      r.team1Id, r.team2Id, r.format);
    const winnerSide = nonTeamWinner === 'draw' || nonTeamWinner === 'tie' ? null
      : verdict?.winner === r.team1Id ? 'team1' : verdict?.winner === r.team2Id ? 'team2'
        : r.winner === name1 ? 'team1' : r.winner === name2 ? 'team2' : null;
    const tied = nonTeamWinner === 'tie' || (nonTeamWinner !== 'draw' && verdict?.winner === 'tie');
    return finish({
      outcome: winnerSide ? 'win' : 'draw', winnerSide,
      headline: winnerSide === 'team1' ? name1 : winnerSide === 'team2' ? name2 : tied ? 'Match tied' : 'Match drawn',
      detail: winnerSide ? r.winDesc || verdict?.desc || null : null,
      team1, team2, chips: [],
    });
  }

  if (kind === 'cricket' && r.team1Score && r.team2Score) {
    const t1 = r.team1Score;
    const t2 = r.team2Score;
    const scores = cricketScorePair(r);
    const team1 = { name: name1, score: scores[0], unit: `${ballsToOvers(num(t1.balls))} ov` };
    const team2 = { name: name2, score: scores[1], unit: `${ballsToOvers(num(t2.balls))} ov` };
    if (num(t1.runs) === num(t2.runs)) {
      return finish({ outcome: 'draw', winnerSide: null, headline: 'Match tied', detail: null, team1, team2, chips: [] });
    }
    const winnerSide = num(t1.runs) > num(t2.runs) ? 'team1' : 'team2';
    // The one cricket margin rule (runs when the side batting first wins, wickets when the chase
    // does). Its all-out count is players - 1, so hand it the quick scorer's own count.
    const margin = getLimitedOversResult({
      team1Id: 'team1', team2Id: 'team2', team1Score: t1, team2Score: t2,
      format: { players: maxWickets + 1 },
    }) || null;
    const summary = cricketSummaryChips({
      t1, t2, format: r.format, battingOrder: r.battingOrder,
      team1Id: r.team1Id || 'team1', team2Id: r.team2Id || 'team2',
      name1, name2, inningsEntries: r.guidedInnings || r.innings, winnerSide,
    });
    // A quick match always bats team 1 first, so the chaser is team 2.
    const detail = withCricketDetail(margin, { ballsLeft: summary.ballsLeft, winnerIsChase: winnerSide === 'team2' });
    return finish({
      outcome: 'win', winnerSide, headline: winnerSide === 'team1' ? name1 : name2,
      detail, team1, team2, chips: [...summary.chips, ...summary.performers],
    });
  }

  const s1 = num(r.score1);
  const s2 = num(r.score2);
  const scores = kind === 'cricket' ? cricketScorePair(r) : [String(s1), String(s2)];
  const team1 = { name: name1, score: scores[0], unit: null };
  const team2 = { name: name2, score: scores[1], unit: null };
  const chips = kind === 'sets' ? setChips(r.sets) : kind === 'goals' ? kabaddiBreakdownChips(r, s1, s2) : [];
  if (r.winner === 'Draw' || r.winner === 'Tie' || s1 === s2) {
    return finish({ outcome: 'draw', winnerSide: null, headline: drawHeadline(r.winner), detail: null, team1, team2, chips });
  }
  const winnerSide = s1 > s2 ? 'team1' : 'team2';
  const detail = kind === 'sets'
    ? lastSetLine(r.sets, winnerSide)
    : `Won by ${plural(Math.abs(s1 - s2), unit)}`;
  return finish({
    outcome: 'win', winnerSide, headline: winnerSide === 'team1' ? name1 : name2,
    detail, team1, team2, chips,
  });
}

/**
 * A tournament result, using its persisted verdict and sport-specific scores.
 * @returns {FinishModel}
 */
export function finishFromVerdict(verdict, { team1Name = 'Team 1', team2Name = 'Team 2', sets, match, scoringUnit } = {}) {
  const v = verdict || {};
  const cricket = match && v.detailLabel === 'runs';
  const [a = '0', b = '0'] = cricket ? cricketScorePair(match) : String(v.scoreLine || '').split(DASH).map((s) => s.trim());
  // A limited-overs side shows the overs it faced under its numeral (18.3 ov, like the
  // concept); a Test side and a side without persisted balls keeps the innings caption.
  const cricketUnit = (score) => {
    if (!match || (Array.isArray(match.innings) && match.innings.length > 0)) return 'innings';
    if (score == null || score.balls == null || !Number.isFinite(Number(score.balls))) return 'innings';
    return `${ballsToOvers(Number(score.balls))} ov`;
  };
  const unit = cricket ? cricketUnit(match?.team1Score) : null;
  const unit2 = cricket ? cricketUnit(match?.team2Score) : null;
  const team1 = { name: team1Name, score: a, unit };
  const team2 = { name: team2Name, score: b, unit: unit2 };
  let chips = setChips(sets);
  if (cricket && match?.team1Score && match?.team2Score) {
    const summary = cricketSummaryChips({
      t1: match.team1Score, t2: match.team2Score, format: match.format, battingOrder: match.battingOrder,
      team1Id: match.team1Id, team2Id: match.team2Id,
      name1: team1Name, name2: team2Name,
      inningsEntries: match.guidedInnings || match.innings, winnerSide: v.winnerSide,
    });
    const chaseSide = Array.isArray(match.battingOrder) && match.battingOrder.length > 0
      ? (match.battingOrder[1] === match.team1Id ? 'team1' : 'team2')
      : 'team2';
    chips = [...summary.chips, ...summary.performers];
    const margin = match.winDesc || getLimitedOversResult(match) || null;
    const detail = withCricketDetail(margin, { ballsLeft: summary.ballsLeft, winnerIsChase: v.winnerSide === chaseSide });
    if (v.status === 'abandoned') {
      return finish({ outcome: 'none', winnerSide: null, headline: ABANDONED_LABEL, detail: null, team1, team2,
        chips: chips.map((chip) => ({ ...chip, side: null })) });
    }
    if (!v.isDecided) {
      return finish({ outcome: 'draw', winnerSide: null, headline: v.headline || 'Match drawn', detail: null, team1, team2, chips });
    }
    return finish({
      outcome: 'win',
      winnerSide: v.winnerSide,
      headline: v.winnerName || (v.winnerSide === 'team1' ? team1Name : team2Name),
      detail,
      team1, team2, chips,
    });
  }
  if (!cricket && match) {
    chips = [...chips, ...kabaddiBreakdownChips(match, a, b)];
  }
  chips = chips.map((chip) => (v.status === 'abandoned' ? { ...chip, side: null } : chip));
  if (v.status === 'abandoned') {
    return finish({ outcome: 'none', winnerSide: null, headline: ABANDONED_LABEL, detail: null, team1, team2, chips });
  }
  if (!v.isDecided) {
    return finish({ outcome: 'draw', winnerSide: null, headline: v.headline || 'Match drawn', detail: null, team1, team2, chips });
  }
  let detail = lastSetLine(sets, v.winnerSide);
  if (cricket) detail = match.winDesc || getLimitedOversResult(match) || null;
  else if (v.detailLabel === 'goals') detail = `Won by ${plural(Math.abs(num(a) - num(b)), scoringUnit || 'goal')}`;
  return finish({
    outcome: 'win',
    winnerSide: v.winnerSide,
    headline: v.winnerName || (v.winnerSide === 'team1' ? team1Name : team2Name),
    detail,
    team1, team2, chips,
  });
}

/** "1h 12m", "18m", "45s"; null when nothing was timed. */
export function formatDuration(seconds) {
  const s = Math.max(0, Math.round(num(seconds)));
  if (!s) return null;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m`;
  return `${s}s`;
}
