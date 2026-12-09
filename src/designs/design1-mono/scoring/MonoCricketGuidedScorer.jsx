import { EARLY_FINISH_MESSAGE } from '../../../utils/matchOutcome';
import { AppScoringConfirmDialog } from '../components/AppScoringPrompt';
import { useWakeLock } from '../../../hooks/useWakeLock';
import { useScoringProgress } from './scoringProgressContext';
import { useMatchCompletion } from '../../../hooks/useMatchCompletion';
import { useState, useMemo, useRef, useEffect, useId } from 'react';
import {
  createInnings,
  makeDelivery,
  applyDelivery,
  editDelivery,
  undo as undoInnings,
  changeStrike,
  applyRetire,
  retiredBatters,
  changeBowler,
  canBowl,
  atBowlerQuota,
  bowlerQuotaUsed,
  deriveInnings,
  deriveChase,
  oversString,
  isLegalDelivery,
  hasWide,
  hasNoBall,
} from '../../../utils/cricketEngine.js';
import WicketSheet from './WicketSheet.jsx';
import BattingCard from '../scorecard/BattingCard';
import BowlingCard from '../scorecard/BowlingCard';
import PlayerPickerSheet from './PlayerPickerSheet.jsx';
import MonoSheet from '../components/MonoSheet.jsx';
import { BoardHeader } from './BoardShell';
import { useTeamColours } from './useTeamColours';
import { sportIdentity } from '../../../lib/sportIdentity';
import { getPowerplayPhase } from '../../../utils/cricketCalculations';
import { resolveGuidedRules, guidedCompletionReason } from '../../../utils/cricketRules';
import './cricketBoard.css';

const RUN_KEYS = [[0, 'Dot'], [1, 'Single'], [2, 'Run 2'], [3, 'Run 3'], [4, 'Four'], [6, 'Six']];
const EXTRA_KEYS = [['wide', 'Wide'], ['no-ball', 'No-ball'], ['bye', 'Bye'], ['leg-bye', 'Leg-bye']];

export function CricketHero({ team, inning, runs, wickets, overs, rate, tags, children, animationKey, inlineOvers, scoreClassName }) {
  return (
    <section className="cricket-hero mono-scorer-main-score" aria-label="Batting innings">
      <div className="cricket-who">
        <p><span>{team} batting</span>{inning && <span> · Innings {inning}</span>}</p>
        {tags}
      </div>
      <div className="ck-hero-top">
        <div className="ck-hero-figure">
          <span key={animationKey} className={`ck-hero-score mono-score ${scoreClassName}${animationKey == null ? '' : ' mono-score-animate'}`} data-testid="hero-score">
            <span>{runs}</span><span className="wk">/{wickets}</span>
            {inlineOvers && <span className="ck-hero-ov">{overs}</span>}
          </span>
          {!inlineOvers && <span className="ck-hero-ov">{overs}</span>}
        </div>
        <span className="ck-hero-crr">{rate}</span>
      </div>
      {children}
    </section>
  );
}

export function CricketOpposition({ name, score, overs }) {
  return (
    <div className="cricket-opposition">
      <span>{name}</span>
      <span><strong>{score ?? 'Yet to bat'}</strong>{overs && <small>{overs}</small>}</span>
    </div>
  );
}

// Finalized Kit Craft aggregate hero (final-cricket.png), shared by the
// limited-overs tournament, Super Over and Test scorers so they render the
// same crb hero as quick match: score + overs figure, CRR, optional chase bar.
export function CricketAggregateHero({ team, inning, runs, wickets, overs, rate, tags, children, animationKey, scoreClassName }) {
  return (
    <section className="cricket-hero cricket-aggregate-hero mono-scorer-main-score" aria-label="Batting innings">
      <div className="cricket-who">
        <p><span>{team} batting</span>{inning && <span> · Innings {inning}</span>}</p>
        {tags}
      </div>
      <div className="ck-hero-top">
        <div className="ck-hero-figure">
          <span key={animationKey} className={`ck-hero-score mono-score ${scoreClassName || ''}${animationKey == null ? '' : ' mono-score-animate'}`} data-testid="hero-score">
            <span>{runs}</span><span className="wk">/{wickets}</span>
            <span className="ck-hero-ov">({overs})</span>
          </span>
        </div>
        <span className="ck-hero-crr">{rate}</span>
      </div>
      {children}
    </section>
  );
}

// "This over" strip inside .cricket-facts: caption + N runs, ball pips and
// the remaining empty legal-ball slots (derived by summariseOver).
export function CricketOverStrip({ overNumber, runs, pips, emptySlots, ballsLabel = false }) {
  return (
    <div className="ck-over-row">
      <div className="ck-over-caption"><strong>{ballsLabel ? 'Recent balls' : `Over ${overNumber}`}</strong><small>{runs} {runs === 1 ? 'run' : 'runs'}</small></div>
      <div className="mono-over-strip" role="group" aria-label="Over deliveries">
        {pips.map((p, i) => (
          <span key={`${i}-${p.label}`}
            className={`mono-over-pip${p.kind === 'four' ? ' mono-over-pip-four' : p.kind === 'six' ? ' mono-over-pip-six' : p.kind === 'wicket' ? ' mono-over-pip-wicket' : ''}`}>
            {p.label}
          </span>
        ))}
        {Array.from({ length: emptySlots }).map((_, i) => (
          <span key={`e${i}`} className="mono-over-pip mono-over-pip-empty" aria-hidden="true" />
        ))}
      </div>
    </div>
  );
}

// C3/C4 Guided cricket scorer. Pure component: the live innings is engine state
// held in React; EVERY stat is derived from deriveInnings/deriveChase — nothing is
// hand-counted. No routing / localStorage / Convex in this slice.

// Accept a player as a bare string id/name, or an object { id, name }.
function normPlayer(p) {
  if (p && typeof p === 'object') {
    const id = p.id ?? p.name;
    return { id, name: p.name ?? p.id ?? id };
  }
  return { id: p, name: p };
}

// Per-ball pip for the "this over" strip (color four/six/wicket per mockup).
function pipFor(d) {
  if (d.wicket) return { label: 'W', cls: 'mono-over-pip-wicket' };
  const extras = d.extras || [];
  const wide = extras.filter((e) => e.type === 'wide').reduce((s, e) => s + e.runs, 0);
  const nb = extras.filter((e) => e.type === 'no-ball').reduce((s, e) => s + e.runs, 0);
  if (wide) return { label: wide > 1 ? `${wide}wd` : 'wd', cls: '' };
  if (nb) {
    // A no-ball hit for runs must show the batter's runs (e.g. 4nb), not bare "nb".
    const bat = d.batsmanRuns || 0;
    const cls = bat === 4 ? 'mono-over-pip-four' : bat === 6 ? 'mono-over-pip-six' : '';
    return { label: bat ? `${bat}nb` : nb > 1 ? `${nb}nb` : 'nb', cls };
  }
  if (d.batsmanRuns === 4) return { label: '4', cls: 'mono-over-pip-four' };
  if (d.batsmanRuns === 6) return { label: '6', cls: 'mono-over-pip-six' };
  const bye = extras
    .filter((e) => e.type === 'bye' || e.type === 'leg-bye')
    .reduce((s, e) => s + e.runs, 0);
  const suffix = extras.some((e) => e.type === 'leg-bye') ? 'lb' : 'b';
  const r = (d.batsmanRuns || 0) + bye;
  if (r === 0) return { label: '·', cls: '' };
  return { label: bye > 0 ? `${r}${suffix}` : String(r), cls: '' };
}

function latestBall(deliveries) {
  for (let i = deliveries.length - 1; i >= 0; i--) {
    const delivery = deliveries[i];
    // Wides and no-balls are still deliveries even when the ball count doesn't advance.
    if (!delivery.deadBall && !delivery.retire
      && (isLegalDelivery(delivery) || hasWide(delivery) || hasNoBall(delivery))) return delivery;
  }
  return null;
}

export default function MonoCricketGuidedScorer({
  format,
  battingTeamName = 'Batting team',
  oppositionName = 'Opposition',
  oppositionScore = null,
  battingTeam = 1,
  team1Color,
  team2Color,
  striker,
  nonStriker,
  bowler,
  target = null,
  initialInnings = null,
  squad = null,
  onStateChange,
  onComplete,
}) {
  const fmt = useMemo(() => resolveGuidedRules(format || {}), [format]);
  const bpo = fmt.ballsPerOver || 6;
  const colourStyle = useTeamColours(team1Color, team2Color, 'cricket');

  const s0 = useMemo(() => normPlayer(striker), [striker]);
  const ns0 = useMemo(() => normPlayer(nonStriker), [nonStriker]);
  const b0 = useMemo(() => normPlayer(bowler), [bowler]);

  // Rehydrate a saved innings when provided (route persistence bridge); otherwise
  // start a fresh innings from the seeded openers/format.
  const [innings, setInnings] = useState(() =>
    initialInnings ??
    createInnings({
      striker: s0.id,
      nonStriker: ns0.id,
      bowler: b0.id,
      target: target ?? null,
      playersPerSide: fmt.playersPerSide,
    })
  );

  const [mode, setMode] = useState('guided'); // 'guided' | 'power'
  const [sheetOpen, setSheetOpen] = useState(false);
  const undoHintId = useId();

  // C6 sheet state.
  const [wicketOpen, setWicketOpen] = useState(false);
  const [extrasOpen, setExtrasOpen] = useState(false);
  // batterPicker: { ctx:'wicket'|'mankad'|'retire', index?, batter?, mode? } | null
  const [batterPicker, setBatterPicker] = useState(null);
  const [bowlerOpen, setBowlerOpen] = useState(false);
  const [retireCfg, setRetireCfg] = useState(null); // { end, mode } | null
  const [penaltyN, setPenaltyN] = useState(5);
  const [toast, setToast] = useState('');
  // Names learned from picks (incoming batters / new bowlers) so the UI can label
  // ids that were never in the seeded trio.
  const [extraNames, setExtraNames] = useState({});
  // Highest completed-over index we've already prompted a bowler change for.
  const overPrompted = useRef(0);

  // Name lookup for the three seeded pointers + anyone picked later.
  const nameMap = useMemo(
    () => ({ [s0.id]: s0.name, [ns0.id]: ns0.name, [b0.id]: b0.name }),
    [s0, ns0, b0]
  );
  const nameOf = (id) => nameMap[id] ?? extraNames[id] ?? id ?? '—';
  const learnName = (p) => setExtraNames((m) => ({ ...m, [p.id]: p.name ?? p.id }));

  const der = useMemo(() => deriveInnings(innings, fmt), [innings, fmt]);
  const chase = useMemo(() => deriveChase(innings, fmt), [innings, fmt]);
  const completion = useMatchCompletion();
  useWakeLock(!completion.isCompleting);
  const [confirmEarlyFinish, setConfirmEarlyFinish] = useState(false);

  const completionReason = (next, derived) => guidedCompletionReason(next, derived, fmt);

  const commitInnings = (next) => {
    if (completionReason(next, deriveInnings(next, fmt))) completion.lock();
    setInnings(next);
  };

  useScoringProgress(innings.deliveries.length > 0);

  // Fire onStateChange after each committed ball (skip the initial mount).
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    if (!completion.committed) onStateChange?.(innings);
  }, [innings]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fire onComplete once when the innings ends (all out / overs done / chased).
  useEffect(() => {
    if (completion.committed) return;
    const reason = completionReason(innings, der);
    if (reason) {
      completion.complete(() => onComplete?.({ innings, ...der, reason }));
    }
  }, [der.wkts, der.legalBalls, der.runs]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-dismiss the inline toast.
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(''), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // ---- engine actions ----
  // Open the quota-aware bowler picker when a legal ball has just closed an over.
  const maybePromptBowler = (nextInn) => {
    const lb = deriveInnings(nextInn, fmt).legalBalls;
    const co = Math.floor(lb / bpo);
    if (lb > 0 && lb % bpo === 0 && overPrompted.current < co && !completion.locked) {
      overPrompted.current = co;
      setBowlerOpen(true);
    }
  };

  // Commit a normal delivery from the live innings; surface a rejection as a toast
  // (the engine THROWS on illegal dismissals) instead of only console.warn.
  const apply = (delivery, { overPrompt = true } = {}) => {
    if (completion.locked || confirmEarlyFinish) return;
    let next;
    try {
      next = applyDelivery(innings, delivery, fmt);
    } catch (e) {
      setToast(e.message);
      return null;
    }
    commitInnings(next);
    if (overPrompt) maybePromptBowler(next);
    return next;
  };

  const scoreRuns = (n) => apply(makeDelivery({ batsmanRuns: n }));
  const scoreExtra = (type, runs = 1) => apply(makeDelivery({ extras: [{ type, runs }] }));

  const playersPerSide = innings.playersPerSide || 11;

  // Batter-picker options: squad batters not already batting / out; retire also
  // offers resumable (retired-hurt/rotate) batters up top.
  const batterOptions = (ctx) => {
    const onField = new Set([innings.striker, innings.nonStriker].filter(Boolean));
    const outIds = new Set(
      Object.entries(der.batters).filter(([, b]) => b.out).map(([id]) => id)
    );
    const base = (squad?.batting || [])
      .map(normPlayer)
      .filter((p) => !onField.has(p.id) && !outIds.has(p.id));
    if (ctx === 'retire') {
      const resume = retiredBatters(innings).map((r) => ({
        id: r.batter,
        name: `Resume ${nameOf(r.batter)}`,
      }));
      return [...resume, ...base.filter((p) => !resume.some((r) => r.id === p.id))];
    }
    return base;
  };

  // Bowler-picker options: squad bowlers (or those already seen), each flagged with
  // canBowl — over-quota shows "quota", consecutive-over shows "consec.".
  const bowlerOptions = () => {
    const seen = new Set(Object.keys(der.bowlers));
    seen.add(b0.id);
    const list = squad?.bowling?.length
      ? squad.bowling.map(normPlayer)
      : [...seen].map((id) => ({ id, name: nameOf(id) }));
    return list.map((p) => {
      const ok = canBowl(innings, p.id, fmt);
      let reason = '';
      if (!ok) {
        // Same split-over quota counting canBowl uses, so a bowler blocked by
        // quota never misreports as a consecutive-over block.
        reason = atBowlerQuota(innings, p.id, fmt) ? 'quota' : 'consec.';
      }
      return { id: p.id, name: p.name, disabled: !ok, reason };
    });
  };

  // Wicket: apply immediately with incoming=null (so the wkt lands now), then open
  // the new-batter picker unless the innings is all out; the pick is injected back
  // into the just-applied delivery via editDelivery.
  const onWicketConfirm = (w) => {
    if (completion.locked || confirmEarlyFinish) return;
    setWicketOpen(false);
    const wicket = { ...w, bowler: innings.bowler, incoming: null, onFreeHit: innings.freeHit };
    let next;
    try {
      next = applyDelivery(innings, makeDelivery({ wicket }), fmt);
    } catch (e) {
      setToast(e.message);
      return;
    }
    commitInnings(next);
    const idx = next.deliveries.length - 1;
    const wkts = deriveInnings(next, fmt).wkts;
    if (wkts < playersPerSide - 1 && !completionReason(next, deriveInnings(next, fmt))) {
      setBatterPicker({ ctx: 'wicket', index: idx });
    } else {
      maybePromptBowler(next); // last wkt could still close an over
    }
  };

  // Mankad: run out the non-striker before the ball; same apply-then-inject flow.
  const doMankad = () => {
    if (completion.locked || confirmEarlyFinish || innings.nonStriker == null) return;
    setSheetOpen(false);
    const wicket = { type: 'mankad', out: innings.nonStriker, bowler: innings.bowler, incoming: null };
    let next;
    try {
      next = applyDelivery(innings, makeDelivery({ wicket }), fmt);
    } catch (e) {
      setToast(e.message);
      return;
    }
    commitInnings(next);
    const idx = next.deliveries.length - 1;
    if (deriveInnings(next, fmt).wkts < playersPerSide - 1 && !completionReason(next, deriveInnings(next, fmt))) {
      setBatterPicker({ ctx: 'mankad', index: idx });
    }
  };

  const onBatterPick = (player) => {
    if (completion.locked || confirmEarlyFinish) return;
    const ctx = batterPicker;
    setBatterPicker(null);
    learnName(player);
    if (!ctx) return;
    if (ctx.ctx === 'retire') {
      try {
        setInnings(applyRetire(innings, { batter: ctx.batter, mode: ctx.mode, incoming: player.id }, fmt));
      } catch (e) {
        setToast(e.message);
      }
      return;
    }
    // wicket / mankad: inject the incoming batter into the stored delivery + replay.
    const orig = innings.deliveries[ctx.index];
    try {
      const { diff, ...ni } = editDelivery(
        innings, ctx.index, { wicket: { ...orig.wicket, incoming: player.id } }, fmt
      );
      setInnings(ni);
      maybePromptBowler(ni);
    } catch (e) {
      setToast(e.message);
    }
  };

  const onBowlerPick = (player) => {
    if (completion.locked || confirmEarlyFinish) return;
    setBowlerOpen(false);
    if (!canBowl(innings, player.id, fmt)) {
      setToast('Bowler not eligible (quota / consecutive over)');
      return;
    }
    setInnings(changeBowler(innings, player.id));
    learnName(player);
  };

  const doUndo = () => {
    if (completion.locked || confirmEarlyFinish) return;
    const next = undoInnings(innings);
    setInnings(next);
    const co = Math.floor(deriveInnings(next, fmt).legalBalls / bpo);
    if (co < overPrompted.current) overPrompted.current = co;
    setWicketOpen(false);
    setExtrasOpen(false);
    // Clear pending pickers whose index/context refers to the just-popped delivery,
    // so a subsequent pick can't editDelivery with a stale/out-of-range index.
    setBatterPicker(null);
    setBowlerOpen(false);
  };

  // SWAP: engine-authoritative ball-free strike change (a correction, not a ball).
  const swapStrike = () => {
    if (completion.locked || confirmEarlyFinish || innings.nonStriker == null) return;
    setInnings((prev) => changeStrike(prev));
    setSheetOpen(false);
  };

  // ⋯More sheet actions
  const doDeadBall = () => {
    setSheetOpen(false);
    apply(makeDelivery({ deadBall: true }), { overPrompt: false });
  };
  const doPenalty = (n = penaltyN) => {
    // Clamp to a positive integer: a blank or negative input must not reach the engine.
    const runs = Math.max(0, Math.floor(Number(n) || 0));
    if (!runs) {
      setToast('Enter a penalty of 1 or more runs');
      return;
    }
    setSheetOpen(false);
    apply(makeDelivery({ extras: [{ type: 'penalty', runs }] }));
  };
  const startRetirePick = () => {
    const end = retireCfg?.end || 'striker';
    const batter = end === 'striker' ? innings.striker : innings.nonStriker;
    const mode = retireCfg?.mode || 'hurt';
    setRetireCfg(null);
    setSheetOpen(false);
    setBatterPicker({ ctx: 'retire', batter, mode });
  };
  const openBowlerPicker = () => {
    setSheetOpen(false);
    setBowlerOpen(true);
  };
  const endInnings = () => {
    if (completion.locked || confirmEarlyFinish) return;
    setSheetOpen(false);
    if (innings.target != null && !completionReason(innings, der)) { setConfirmEarlyFinish(true); return; }
    completion.complete(() => onComplete?.({ innings, ...der, reason: 'manual-innings' }));
  };
  const endMatch = (confirmed = false) => {
    confirmed = confirmed === true;
    if (completion.locked || (!confirmed && confirmEarlyFinish)) return;
    setSheetOpen(false);
    if (!confirmed && !(innings.target != null && completionReason(innings, der))) { setConfirmEarlyFinish(true); return; }
    setConfirmEarlyFinish(false);
    completion.complete(() => onComplete?.({ innings, ...der, reason: 'manual-match' }));
  };

  // ---- derived view data ----
  const currentOverNo = Math.floor(der.legalBalls / bpo) + 1;
  const overDeliveries = innings.deliveries.filter(
    (d) => d.overNo === currentOverNo && !d.deadBall && !d.retire
  );
  const legalInOver = overDeliveries.filter(isLegalDelivery).length;
  const emptySlots = Math.max(0, bpo - legalInOver);
  const overRuns = deriveInnings({ deliveries: overDeliveries }, fmt).runs;
  const powerplay = getPowerplayPhase({ powerplay: fmt.powerplays }, currentOverNo);

  const sBat = der.batters[innings.striker] || { R: 0, B: 0 };
  const nsBat = der.batters[innings.nonStriker] || { R: 0, B: 0 };
  const bowlFig = der.bowlers[innings.bowler] || { O: '0', R: 0, W: 0 };
  const strikerName = nameOf(innings.striker);
  const nonStrikerName = nameOf(innings.nonStriker);
  const bowlerName = nameOf(innings.bowler);

  // C5 enrichments — every figure engine-derived (SR/Econ come straight off
  // deriveInnings; partnership balls are folded from the deliveries, matching the
  // engine's runs-reset-on-wicket rule).
  const loneBatter = innings.nonStriker == null; // last-man-stands: single card

  // Current (unbeaten) partnership: engine gives runs; count legal balls since the
  // last wicket the same way the engine resets partnershipRuns.
  const lastPartnership = der.partnerships[der.partnerships.length - 1];
  const partnershipRuns = lastPartnership?.unbeaten ? lastPartnership.runs : 0;
  let pshipBalls = 0;
  for (const d of innings.deliveries) {
    if (d.deadBall) continue;
    if (isLegalDelivery(d)) pshipBalls++;
    if (d.wicket) pshipBalls = 0;
  }

  // Bowler over-quota: completed legal overs AND split-over quota usage (the
  // same counting canBowl uses), shown against the cap.
  const bowlerBalls = innings.deliveries.reduce(
    (n, d) => n + (isLegalDelivery(d) && d.bowler === innings.bowler ? 1 : 0), 0);
  const bowlerOvers = Math.max(Math.floor(bowlerBalls / bpo), bowlerQuotaUsed(innings, innings.bowler, fmt));
  const overCap = fmt.maxOversPerBowler; // null => no quota, no warning
  const atQuota = atBowlerQuota(innings, innings.bowler, fmt);

  const hasTarget = innings.target != null;
  // Overs remaining in the innings (only meaningful when NOT chasing — the hero
  // already shows OFF <ballsLeft> for a chase).
  const totalBalls = fmt.maxLegalBalls || 0;
  const oversLeft = totalBalls > 0
    ? oversString(Math.max(0, totalBalls - der.legalBalls), bpo)
    : null;
  const restore = deriveInnings(undoInnings(innings), fmt);
  const canUndo = innings.deliveries.length > 0 && !completion.locked;
  const undoHint = canUndo
    ? `Back to ${restore.overs.includes('.') ? restore.overs : `${restore.overs}.0`} · ${restore.runs}/${restore.wkts}`
    : 'Nothing to undo';
  const lastBall = latestBall(innings.deliveries);

  return (
    <div className="mono-scorer-screen cricket-board" data-cricket-board="" data-batting={battingTeam === 2 ? 'b' : 'a'} style={colourStyle} inert={completion.isCompleting ? '' : undefined}>
      <style>{STYLES}</style>
      {confirmEarlyFinish && <AppScoringConfirmDialog title="End match?" message={EARLY_FINISH_MESSAGE} confirmLabel="End match" cancelLabel="Keep scoring" onCancel={() => setConfirmEarlyFinish(false)} onConfirm={() => endMatch(true)} />}
      <div className="mono-scorer-shell sb crb">
        <h1 className="sr-only">Cricket match scorer</h1>

        <BoardHeader title={fmt.name || 'Cricket'} sportColour={sportIdentity('cricket')?.core}
          subtitle={`Over ${der.overs.includes('.') ? der.overs : `${der.overs}.0`}${hasTarget ? ` · Chasing ${innings.target}` : oversLeft != null ? ` · ${oversLeft} ov left` : ''}`}
          onFinish={endMatch} />

        <CricketHero team={battingTeamName} inning={hasTarget ? 2 : 1} runs={der.runs} wickets={der.wkts}
          scoreClassName="mono-scorer-score-value"
          overs={`(${der.overs})`} rate={`CRR ${chase.CRR.toFixed(2)}`}
          tags={powerplay && <span className="cricket-moment">{powerplay.label}</span>}>
          {hasTarget ? (
            <div className="ck-hero-chase" data-testid="chase-need">
              <span>
                NEED <b className="need">{chase.runsNeeded}</b> OFF <b>{chase.ballsLeft}</b>
              </span>
              <span>RRR <b>{chase.RRR.toFixed(2)}</b></span>
              <span className="ck-target">Target {innings.target}</span>
            </div>
          ) : null}
        </CricketHero>

        {mode === 'power' ? (
          <div className="ck-power-ph" data-testid="power-placeholder">
            Power mode — coming next
          </div>
        ) : (
          <>
          <section className="cricket-facts" aria-label="Innings facts">
            <CricketOpposition name={oppositionName}
              score={oppositionScore && `${oppositionScore.runs}/${oppositionScore.wickets}`}
              overs={oppositionScore && `${oversString(oppositionScore.balls, bpo)} ov`} />
            <div className={`ck-players${loneBatter ? ' ck-players-lone' : ''}`} aria-label="Current players" role="group">
              <div className="ck-player ck-player-striker">
                <span className="ck-player-role">Striker</span>
                <div className="ck-player-name" data-testid="striker-name" title={strikerName}>{strikerName}</div>
                <div className="ck-player-fig" data-testid="striker-fig">{sBat.R} ({sBat.B})</div>
                {loneBatter && <span className="ck-lastman" data-testid="lastman">Last Man Batting</span>}
              </div>
              {loneBatter ? null : (
                <div className="ck-player">
                  <span className="ck-player-role">Non-striker</span>
                  <div className="ck-player-name" data-testid="nonstriker-name" title={nonStrikerName}>{nonStrikerName}</div>
                  <div className="ck-player-fig">{nsBat.R} ({nsBat.B})</div>
                </div>
              )}
              <div className="ck-player">
                <span className="ck-player-role">Bowler</span>
                <div className="ck-player-name" title={bowlerName}>{bowlerName}</div>
                <div className="ck-player-fig" data-testid="bowler-fig">{bowlFig.W}–{bowlFig.R} ({bowlFig.O})</div>
                {overCap != null ? (
                  <div
                    className={`ck-quota${atQuota ? ' ck-quota-max' : ''}`}
                    data-testid="bowler-quota"
                  >
                    {bowlerOvers}/{overCap} ov{atQuota ? ' · max' : ''}
                  </div>
                ) : null}
              </div>
            </div>

            {/* Current partnership (hidden when a lone batter stands) */}
            {loneBatter ? null : (
              <div className="ck-pship" data-testid="partnership">
                <span>Partnership</span>
                <strong>{partnershipRuns} ({pshipBalls})</strong>
              </div>
            )}

            <div className="ck-over-row">
              <div className="ck-over-caption"><strong>Over {currentOverNo}</strong><small>{overRuns} {overRuns === 1 ? 'run' : 'runs'}</small></div>
              <div className="mono-over-strip" role="group" aria-label="Over deliveries">
                {overDeliveries.map((d, i) => {
                  const p = pipFor(d);
                  return (
                    <span
                      key={i}
                      className={`mono-over-pip ${p.cls}`}
                      data-testid="over-pip"
                    >
                      {p.label}
                    </span>
                  );
                })}
                {Array.from({ length: emptySlots }).map((_, i) => (
                  <span key={`e${i}`} className="mono-over-pip mono-over-pip-empty" aria-hidden="true" />
                ))}
              </div>
            </div>
          </section>

            <section className="big5" aria-labelledby="cricket-score-label">
              <div className="big5-caption">
                <h2 id="cricket-score-label">Score this ball</h2>
                {innings.freeHit && <span className="ck-freehit" data-testid="freehit-badge">FREE HIT</span>}
              </div>
              <div className="big5-grid" role="group" aria-label="Runs">
                {RUN_KEYS.map(([runs, label]) => (
                  <button key={runs} type="button" className={`big5-key${runs === 4 || runs === 6 ? ' ck-boundary' : ''}`}
                    aria-label={label} onClick={() => scoreRuns(runs)}>{runs}</button>
                ))}
              </div>
              <div className="ck-action-grid">
                <button
                  type="button"
                  className="se-ctl ck-wicket"
                  aria-label="Wicket"
                  aria-haspopup="dialog"
                  aria-expanded={wicketOpen}
                  onClick={() => setWicketOpen(true)}
                >
                  Wicket
                </button>
                <button type="button" className="se-ctl" aria-haspopup="dialog" aria-expanded={extrasOpen}
                  onClick={() => setExtrasOpen(true)}>Extras</button>
              </div>
            </section>
          </>
        )}
        <div className="ck-utility" role="group" aria-label="Scoring utilities">
          <button type="button" className="se-ctl ck-utility-key ck-utility-undo" onClick={doUndo}
            disabled={!canUndo} aria-label="Undo last ball" aria-describedby={undoHintId}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-2" />
            </svg>
            Undo
          </button>
          <div className="ck-utility-status" role="status" aria-label="Innings status">
            <span>{hasTarget ? 'Second innings' : 'First innings'}</span>
            <strong>{lastBall ? `Last ball ${pipFor(lastBall).label}` : fmt.name || 'Cricket'}</strong>
          </div>
          <button type="button" className="se-ctl ck-utility-key" aria-label="More options" aria-haspopup="dialog"
            aria-expanded={sheetOpen} aria-controls="cricket-options" onClick={() => setSheetOpen(true)}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" />
            </svg>
            More
          </button>
        </div>
        <span className="sr-only" id={undoHintId}>{undoHint}</span>
      </div>

      <MonoSheet open={extrasOpen} onClose={() => setExtrasOpen(false)} title="Extras">
        <div className="ck-extras-sheet">
          <div className="ck-action-grid" role="group" aria-label="Extras">
            {EXTRA_KEYS.map(([type, label]) => (
              <button key={type} type="button" className="se-ctl" aria-label={label}
                onClick={() => { setExtrasOpen(false); scoreExtra(type); }}>{label} +1</button>
            ))}
          </div>
          <div className="ck-action-grid" role="group" aria-label="Other runs">
            {[5, 7].map((runs) => (
              <button key={runs} type="button" className="se-ctl" aria-label={`Run ${runs}`}
                onClick={() => { setExtrasOpen(false); scoreRuns(runs); }}>{runs} runs</button>
            ))}
          </div>
        </div>
      </MonoSheet>

      {/* ⋯More bottom-sheet — reuses MonoSheet for dialog role, Escape + focus trap */}
      <MonoSheet
        open={sheetOpen}
        onClose={() => { setRetireCfg(null); setSheetOpen(false); }}
        title="Match options"
      >
        <div id="cricket-options" className="menu-panel-body" data-testid="more-sheet">
            <div className="ck-mode" role="group" aria-label="Scorer mode">
              <button
                type="button"
                className={`ck-mode-btn${mode === 'guided' ? ' on' : ''}`}
                aria-pressed={mode === 'guided'}
                onClick={() => setMode('guided')}
              >
                Guided
              </button>
              <button
                type="button"
                className={`ck-mode-btn${mode === 'power' ? ' on' : ''}`}
                aria-pressed={mode === 'power'}
                onClick={() => setMode('power')}
              >
                Power
              </button>
            </div>

            {retireCfg ? (
              <div className="menu-retire" data-testid="retire-config">
                <span className="sec-lbl">Retire — who?</span>
                <div className="menu-row">
                  {['striker', 'non-striker'].map((end) => (
                    <button
                      key={end}
                      type="button"
                      className={`pill${retireCfg.end === end ? ' on' : ''}`}
                      aria-pressed={retireCfg.end === end}
                      onClick={() => setRetireCfg((c) => ({ ...c, end }))}
                      disabled={end === 'non-striker' && innings.nonStriker == null}
                    >
                      {end === 'striker' ? nameOf(innings.striker) : nameOf(innings.nonStriker)}
                    </button>
                  ))}
                </div>
                <span className="sec-lbl">Mode</span>
                <div className="menu-row">
                  {[
                    ['hurt', 'Retired hurt'],
                    ['out', 'Retired out'],
                    ['rotate', 'Rotate'],
                  ].map(([m, lbl]) => (
                    <button
                      key={m}
                      type="button"
                      className={`pill${retireCfg.mode === m ? ' on' : ''}`}
                      aria-pressed={retireCfg.mode === m}
                      onClick={() => setRetireCfg((c) => ({ ...c, mode: m }))}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <div className="menu-actions">
                  <button type="button" className="menu-end" onClick={startRetirePick}>
                    Continue
                  </button>
                  <button type="button" className="menu-end danger" onClick={() => setRetireCfg(null)}>
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="menu-row">
                  <button type="button" className="pill" onClick={doDeadBall}>Dead ball</button>
                  <button type="button" className="pill" onClick={doMankad} disabled={innings.nonStriker == null}>Mankad</button>
                  <button type="button" className="pill" onClick={() => doPenalty(5)}>Penalty +5</button>
                  <button type="button" className="pill" onClick={openBowlerPicker}>Change bowler</button>
                  <button type="button" className="pill" onClick={swapStrike} disabled={completion.locked || loneBatter}>Swap strike</button>
                  <button
                    type="button"
                    className="pill"
                    onClick={() => setRetireCfg({ end: 'striker', mode: 'hurt' })}
                  >
                    Retire
                  </button>
                  <button type="button" className="pill" onClick={doUndo}>Correct last ball</button>
                </div>
                <div className="menu-penalty">
                  <label className="sec-lbl" htmlFor="ck-penalty-n">Penalty runs</label>
                  <div className="pick-custom">
                    <input
                      id="ck-penalty-n"
                      type="number"
                      min="1"
                      className="pick-input"
                      aria-label="Penalty runs"
                      value={penaltyN}
                      onChange={(e) => setPenaltyN(e.target.value)}
                    />
                    <button type="button" className="pill" onClick={() => doPenalty(penaltyN)}>
                      Add penalty
                    </button>
                  </div>
                </div>
                <div className="menu-actions">
                  <button type="button" className="menu-end" onClick={endInnings}>End innings</button>
                  <button type="button" className="menu-end danger" onClick={endMatch}>End match</button>
                </div>
              </>
            )}
          <div className="cricket-scorecard">
            <BattingCard deliveries={[]} players={{ ...nameMap, ...extraNames }} strikerId={innings.striker}
              scorerRows={Object.entries(der.batters).map(([batterId, b]) => ({ batterId, runs: b.R, balls: b.B, fours: b['4s'], sixes: b['6s'], strikeRate: b.B ? b.SR : null, out: b.out, dismissal: b.out ? { kind: 'out' } : null }))} />
            <BowlingCard deliveries={[]} players={{ ...nameMap, ...extraNames }}
              scorerRows={Object.entries(der.bowlers).map(([bowlerId, b]) => ({ bowlerId, overs: b.O, maidens: b.M, runs: b.R, wickets: b.W, economy: b.Econ }))} />
          </div>
        </div>
      </MonoSheet>

      {/* C6 how-out sheet — replaces the inline flow */}
      <WicketSheet
        open={wicketOpen}
        onClose={() => setWicketOpen(false)}
        inn={innings}
        format={fmt}
        onConfirm={onWicketConfirm}
      />

      {/* New-batter picker (wicket / mankad / retire incoming) */}
      <PlayerPickerSheet
        open={!!batterPicker}
        onClose={() => setBatterPicker(null)}
        title="New batter"
        options={batterPicker ? batterOptions(batterPicker.ctx) : []}
        onPick={onBatterPick}
        allowCustom
      />

      {/* Quota-aware bowler picker (over end / manual change) */}
      <PlayerPickerSheet
        open={bowlerOpen}
        onClose={() => setBowlerOpen(false)}
        title="New bowler"
        options={bowlerOptions()}
        onPick={onBowlerPick}
        allowCustom
      />

      {toast ? (
        <div className="ck-toast" role="alert" data-testid="scorer-toast" onClick={() => setToast('')}>
          {toast}
        </div>
      ) : null}
    </div>
  );
}

const STYLES = `
.ck-mode { display: inline-flex; border: 1px solid var(--se-color-line); border-radius: 999px; overflow: hidden; }
.ck-mode-btn { border: none; background: transparent; font-family: var(--se-font-mono); font-size: 0.625rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--se-color-ink-muted); padding: 5px 10px; cursor: pointer; }
.ck-power-ph { margin-top: 10px; padding: 40px 16px; text-align: center; border: 1px solid var(--se-color-line-soft); border-radius: 14px; font-family: var(--se-font-mono); font-size: 0.8125rem; font-weight: 700; color: var(--se-color-ink-muted); }
.sec-lbl { display: block; font-family: var(--se-font-mono); font-size: 0.625rem; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; color: var(--se-color-ink-faint); margin-bottom: 5px; }
.pill { display: inline-flex; align-items: center; justify-content: center; min-height: 40px; border: 1px solid color-mix(in oklch, var(--se-color-line) 40%, transparent); background: var(--se-color-surface); color: var(--se-color-ink); border-radius: 999px; padding: 8px 15px; font-family: var(--se-font-sans); font-size: 0.8125rem; font-weight: 600; cursor: pointer; }
.menu-row { display: flex; flex-wrap: wrap; gap: 6px; }
.menu-row .pill { min-height: 48px; padding: 6px 12px; font-size: 0.75rem; color: var(--se-color-ink-soft); }
.menu-actions { display: flex; gap: 8px; margin-top: 2px; }
.menu-end { flex: 1; min-height: 42px; border-radius: 10px; border: 1px solid var(--se-color-action); background: var(--se-color-action); color: var(--se-color-inverse); font-family: var(--se-font-sans); font-size: 0.8125rem; font-weight: 700; cursor: pointer; }
.wk-note { font-family: var(--se-font-mono); font-size: 0.6875rem; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: var(--se-color-danger); margin: 0; }
.wk-step { display: flex; flex-direction: column; gap: 8px; }
.wk-q { font-family: var(--se-font-mono); font-size: 0.625rem; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; color: var(--se-color-ink-faint); }
.wk-more { color: var(--se-color-ink-muted); }
.pick-list { display: flex; flex-direction: column; gap: 6px; }
.pick-opt { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 44px; padding: 8px 14px; border: 1px solid color-mix(in oklch, var(--se-color-line) 40%, transparent); background: var(--se-color-surface); color: var(--se-color-ink); border-radius: 10px; font-family: var(--se-font-sans); font-size: 0.8125rem; font-weight: 600; cursor: pointer; text-align: left; }
.pick-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pick-reason { flex: none; font-family: var(--se-font-mono); font-size: 0.5625rem; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: var(--se-color-danger); }
.pick-custom { display: flex; gap: 7px; }
.pick-input { flex: 1; min-width: 0; min-height: 40px; padding: 8px 12px; border: 1px solid var(--se-color-line); border-radius: 10px; background: var(--se-color-surface); color: var(--se-color-ink); font-family: var(--se-font-sans); font-size: 0.8125rem; }
.pick-custom .pill { flex: none; }
.menu-retire, .menu-penalty { display: flex; flex-direction: column; gap: 6px; }
.menu-penalty { margin-top: 2px; }
.ck-toast { position: fixed; left: 50%; bottom: calc(18px + var(--se-safe-bottom)); transform: translateX(-50%); z-index: 60; max-width: 360px; padding: 10px 16px; border-radius: 10px; background: var(--se-color-ink); color: var(--se-color-inverse); font-family: var(--se-font-sans); font-size: 0.8125rem; font-weight: 600; box-shadow: 0 6px 20px color-mix(in oklch, black 30%, transparent); cursor: pointer; }
`;
