import { useEffect, useId, useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { BoardHeader, BoardOptionsSheet, BoardSheetGroup } from './BoardShell';
import KabaddiScoreStrip from './KabaddiScoreStrip';
import { sportIdentityVars } from '../../../lib/sportIdentity';
import {
  boardView, callDeadline, canCancelRaid, cancelLiveRaid, canUndo, confirmRuling, confirmTechnical, hasRoster, lastAction, liveRaids, momentOf,
  namedOutMap, nextUndoTarget, playerName, raiderLost, raidFlags, readback, renameLast, rulingFor, startNextHalf, togglePause, tryRuling,
  tryTechnical, undoLabel, undoMatch,
} from '../../../utils/kabaddiBoardModel';
import './kabaddiOneTap.css';
import './kabaddiLive.css';

// Kabaddi scorer, clean flow (Harsha, 2026-12-05). Step 1 is always ready: the raiding team's
// outcome is one tap (+1, +2, 3+ for back safe, or the raid ended: Empty raid, Tackled, Raider
// out) and the raid is recorded durably at once through the engine. Step 2 is optional: when the
// defending team has a named roster, a card right after a back-safe raid names who was touched or
// stepped out. It edits the raid that is already saved (renameLast), so dismissing it, or a refresh,
// never loses the raid. Every number and rule comes from the raid engine through kabaddiBoardModel;
// this view decides nothing about the rules.

const mmss = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const teamKey = (team) => (team === 0 ? 'a' : 'b');
const BONUS = { bonusAwarded: true, bonusBeforeContact: true };

const pointsFor = (entry, team) => entry.effects.awards.filter((a) => a.team === team).reduce((sum, a) => sum + a.points, 0);

/** "Royals +3 · Strikers +1 · all out": what an engine record awards, in words. */
function effectLine(entry, names) {
  const parts = [0, 1].filter((team) => pointsFor(entry, team) > 0).map((team) => `${names[team]} +${pointsFor(entry, team)}`);
  if (entry.effects.allOut.length) parts.push('all out');
  return parts.length ? parts.join(' · ') : 'No points';
}

/** The few words for a recorded raid in the Last raid slot. */
function outcomeWord(entry) {
  if (entry.type === 'technical') return 'Technical point';
  // An all-out ends the raid whatever the tap was, and the engine record persists it:
  // check it before the outcome switch so a refresh keeps "All out" instead of
  // falling back to "Back safe" once the ephemeral moment state is gone (#305).
  if (entry.effects?.allOut?.length) return 'All out';
  const super_ = entry.effects.awards.some((a) => a.category === 'superTackleExtra');
  switch (entry.outcome) {
    case 'touch': return 'Back safe';
    case 'bonus': return 'Bonus only';
    case 'empty': return 'Empty raid';
    case 'tackled': return super_ ? 'Super tackle' : 'Tackled';
    case 'selfOut': return super_ ? 'Super tackle' : 'Raider out';
    case 'doOrDieFailure': return 'Do or die lost';
    case 'mixed': return raiderLost(entry) ? (super_ ? 'Super tackle' : 'Raider out') : 'Back safe';
    default: return 'Recorded';
  }
}

/** Mixed ruling for a back-safe raid when some of the named defenders stepped out of the court. */
const steppedRuling = (detail, picks) => ({
  type: 'mixed',
  reason: 'Defender stepped out',
  dismissals: picks.map((p) => ({ team: detail.defender, slotId: p.slot, category: p.kind === 'touched' ? 'touch' : 'defenderOut' })),
  ...(detail.ruling.bonusAwarded ? BONUS : {}),
});

export default function KabaddiLive({ initialMatch, colourStyle, title, subtitle, isLive, now = Date.now, onSave, onFinish, onDiscard, notice, broadcast }) {
  const [match, setMatch] = useState(initialMatch);
  const [bonusOn, setBonusOn] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [detail, setDetail] = useState(null); // Step 2: { id, ruling, atMs, defender, picks, mode, applied }
  const [moment, setMoment] = useState(null);
  const [flash, setFlash] = useState(null);
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const at = Math.max(now(), match.state.clock?.anchorMonotonicMs ?? 0, match.state.activeRaid?.raidClock?.anchorMonotonicMs ?? 0);
  const view = boardView(match, at);
  const { state } = match;
  const raiding = view.raidingTeam;
  const defending = 1 - raiding;
  const scoring = ['ready', 'playing', 'halfPending', 'fullPending'].includes(view.phase);
  const names = state.teams.map((t) => t.name);
  const live = Boolean(state.activeRaid); // a raid an older build left open: the next outcome ends it, Undo cancels it

  const save = (next) => {
    if (onSave?.(next) === false) return false;
    setMatch(next);
    return true;
  };

  // ---- Step 1 ----
  const bonusOk = scoring && Boolean(tryRuling(state, rulingFor({ kind: 'empty', bonus: true }), { atMs: at }));
  const bonusActive = bonusOn && bonusOk;
  const rulings = {
    count: (n) => rulingFor({ kind: 'touch', count: n, bonus: bonusActive }),
    empty: rulingFor({ kind: 'empty', bonus: bonusActive }),
    tackled: rulingFor({ kind: 'tackled', bonus: bonusActive }),
    raiderOut: rulingFor({ kind: 'raiderOut', bonus: bonusActive }),
  };
  const attempt = (ruling) => (scoring ? tryRuling(state, ruling, { atMs: at }) : null);
  const onMat = view.mat[defending].on;

  const record = (ruling) => {
    if (!scoring) return;
    let next;
    try { next = confirmRuling(match, ruling, { atMs: at }); } catch { return; }
    if (!save(next)) return;
    const entry = liveRaids(next.state)[0];
    setFlash(entry.id);
    setBonusOn(false);
    setExpanded(false);
    const big = momentOf(entry);
    setMoment(big ? { ...big, id: entry.id } : null);
    setDetail(ruling.type === 'touch' && hasRoster(next, defending)
      ? { id: entry.id, ruling, atMs: at, defender: defending, picks: [], mode: 'touched', applied: false }
      : null);
  };

  const countKeys = (expanded ? Array.from({ length: Math.max(0, onMat - 2) }, (_, i) => i + 3) : [1, 2]).map((n) => {
    const entry = attempt(rulings.count(n));
    return { key: n, label: `+${n}`, entry, ruling: rulings.count(n) };
  });
  const endKeys = [
    { key: 'empty', label: 'Empty raid', ruling: rulings.empty },
    { key: 'tackled', label: 'Tackled', ruling: rulings.tackled },
    { key: 'raiderOut', label: 'Raider out', ruling: rulings.raiderOut },
  ].map((k) => {
    const entry = attempt(k.ruling);
    let hint = entry ? effectLine(entry, names) : 'Not now';
    if (entry?.outcome === 'doOrDieFailure') hint = `Do or die: raider out · ${hint}`;
    return { ...k, entry, hint };
  });

  // ---- Step 2 ----
  const latest = lastAction(state);
  const lastEntry = latest?.type === 'raid' ? latest : null;
  const step2 = !live && detail && nextUndoTarget(state)?.id === detail.id && lastEntry?.id === detail.id ? detail : null;

  const pickDefender = (slot) => {
    const d = step2;
    const need = d.ruling.count;
    const has = d.picks.find((p) => p.slot === slot);
    if (!has && d.picks.length >= need) return;
    const picks = has ? d.picks.filter((p) => p.slot !== slot) : [...d.picks, { slot, kind: d.mode }];
    const commit = { id: d.id, ruling: d.ruling, atMs: d.atMs };
    let next = match;
    if (picks.length === need) {
      next = picks.every((p) => p.kind === 'touched')
        ? renameLast(match, commit, { outs: picks.map((p) => p.slot) })
        : renameLast(match, { ...commit, ruling: steppedRuling(d, picks) }, {});
    } else if (d.applied) next = renameLast(match, commit, {});
    if (!next) return;
    if (next !== match && !save(next)) return;
    const id = nextUndoTarget(next.state).id;
    setDetail({ ...d, picks, applied: picks.length === need, id });
    setMoment((m) => (m ? { ...m, id } : m));
  };
  const setMode = (mode) => setDetail((d) => (d ? { ...d, mode } : d));

  // ---- actions ----
  const technical = (team) => {
    if (!scoring || !tryTechnical(state, team, { atMs: at })) return;
    if (!save(confirmTechnical(match, team, { atMs: at }))) return;
    setDetail(null);
    setMoment(null);
    setFlash(null);
    setBonusOn(false);
  };

  // One Undo tap takes back the last journal action: a raid, a technical point or a clock action.
  // A raid an older build left open is cancelled instead.
  const stepBack = () => {
    const next = live ? cancelLiveRaid(match) : undoMatch(match);
    if (!next || !save(next)) return;
    setDetail(null);
    setMoment(null);
    setFlash(null);
    setBonusOn(false);
  };
  const undoable = live ? canCancelRaid(state) : canUndo(state);
  const undoHint = live ? `Cancel raid ${state.raidNumber + 1}` : undoLabel(state) || 'Nothing to undo';

  // ---- derived for the bar and strip ----
  const namedOut = namedOutMap(state);
  const flags = raidFlags(match, lastEntry, { outsNamed: Boolean(lastEntry?.input.outsInOrder || lastEntry?.input.dismissals), namedOut, raiderNamed: false });
  const halfWord = !view.timed ? view.progress : view.phase === 'finishReview' ? 'Full time' : view.phase === 'halfTime' ? 'Half time' : view.paused ? 'Paused' : view.half === 1 ? '1st half' : '2nd half';

  let lastRaid = { word: 'None yet', full: 'No raid yet' };
  if (view.phase === 'finishReview') {
    const [a, b] = view.totals;
    const text = a === b ? `Draw ${a}–${b}` : `${names[a > b ? 0 : 1]} win by ${Math.abs(a - b)}`;
    lastRaid = { word: text, full: text };
  } else if (latest) {
    const picked = latest.type === 'raid' && Boolean(latest.input.outsInOrder || latest.input.dismissals);
    const known = latest.type === 'raid' ? {
      back: (team, slots) => {
        if (!hasRoster(match, team)) return null;
        const wasNamed = (slot) => latest.before.outQueue[team].find((o) => o.slotId === slot)?.outEventId === namedOut[team][slot];
        return slots.every(wasNamed) ? slots.map((slot) => view.mat[team].players.find((p) => p.slot === slot)?.name).filter(Boolean) : null;
      },
    } : null;
    lastRaid = {
      word: moment && moment.id === latest.id ? moment.word : outcomeWord(latest),
      full: readback(match, latest, { guessed: !picked, known, raiderNamed: false }),
    };
  }

  const technicals = [0, 1].map((team) => {
    const entry = scoring ? tryTechnical(state, team, { atMs: at }) : null;
    return { team, entry, sub: entry ? readback(match, entry) : live ? 'Between raids only' : 'Not now' };
  });

  const recorded = step2 && lastEntry ? {
    word: outcomeWord(lastEntry),
    award: `${names[lastEntry.raidingTeam]} +${pointsFor(lastEntry, lastEntry.raidingTeam)}`,
    players: lastEntry.before.mat[step2.defender].map((slot) => ({ slot, name: playerName(match, step2.defender, slot) })),
  } : null;

  return (
    <KabaddiLiveBoard
      title={title} subtitle={subtitle} colourStyle={colourStyle}
      view={view} names={names} clock={mmss(view.remainingMs)} halfWord={halfWord} scoring={scoring}
      flags={flags} flashId={flash} isLive={Boolean(isLive)}
      raiding={raiding} defending={defending} expanded={expanded} onMat={onMat}
      bonus={{ on: bonusActive, ok: bonusOk }} countKeys={countKeys} endKeys={endKeys}
      step2={step2} recorded={recorded}
      lastRaid={lastRaid}
      technicals={state.rules.technical === 'off' ? [] : technicals}
      canUndo={undoable} undoHint={undoHint}
      onBonus={() => setBonusOn((on) => !on)} onExpand={setExpanded} onRecord={record}
      onPick={pickDefender} onMode={setMode} onDone={() => setDetail(null)}
      onTechnical={technical}
      onTimeUp={() => {
        if (view.remainingMs > 0) { onFinish(); return; }
        save(callDeadline(match, at));
      }}
      notice={notice} broadcast={broadcast}
      onUndo={stepBack}
      onClock={() => save(togglePause(match, at))}
      onStartHalf={() => save(startNextHalf(match, at))}
      onFinish={onFinish} onDiscard={onDiscard}
    />
  );
}

KabaddiLive.propTypes = {
  initialMatch: PropTypes.object.isRequired,
  colourStyle: PropTypes.object.isRequired,
  title: PropTypes.string.isRequired,
  subtitle: PropTypes.string,
  now: PropTypes.func,
  onSave: PropTypes.func,
  onFinish: PropTypes.func.isRequired,
  onDiscard: PropTypes.func.isRequired,
  isLive: PropTypes.bool,
  notice: PropTypes.node,
  broadcast: PropTypes.node,
};

/** Presentation only: every label, number and enabled state arrives as a prop. */
export function KabaddiLiveBoard({
  title, subtitle, colourStyle, view, names, clock, halfWord, scoring, flags, flashId, isLive, raiding, defending, expanded, onMat, bonus, countKeys, endKeys,
  step2, recorded, lastRaid, technicals, canUndo: undoable, undoHint: hint, onBonus, onExpand, onRecord, onPick, onMode, onDone, onTechnical, onUndo, onClock,
  onStartHalf, onFinish, onDiscard, onTimeUp, notice, broadcast,
}) {
  const [optionsOpen, setOptionsOpen] = useState(false);
  const sheetId = useId();
  const countId = useId();
  const endingsId = useId();
  const hintId = useId();
  const style = useMemo(() => ({ ...colourStyle, ...sportIdentityVars('kabaddi') }), [colourStyle]);
  const close = (fn) => () => { fn(); setOptionsOpen(false); };
  const sides = `kl-def-${teamKey(defending)} kl-rd-${teamKey(raiding)}`;

  let pad;
  if (step2 && recorded) {
    const need = step2.ruling.count;
    pad = (
      <section className={`kl-detail ${sides}`} aria-label="Name the defenders">
        <div className="kl-detail-head">
          <span className="kl-label">Recorded</span>
          <h2>{recorded.word}</h2>
          <b>{recorded.award}</b>
        </div>
        <h3 className="kl-label kl-detail-sub">{names[step2.defender]} on the mat</h3>
        <div className="kl-mode" role="group" aria-label="What a tap on a player marks">
          <button className="se-ctl" type="button" aria-pressed={step2.mode === 'touched'} onClick={() => onMode('touched')}>Touched</button>
          {view.rules.boundary !== 'none' && <button className="se-ctl" type="button" aria-pressed={step2.mode === 'out'} onClick={() => onMode('out')}>Stepped out</button>}
        </div>
        <div className="kl-picks" role="group" aria-label={`${names[step2.defender]} on the mat`}>
          {recorded.players.map((p) => {
            const pick = step2.picks.find((x) => x.slot === p.slot);
            return (
              <button key={p.slot} type="button" className={`se-ctl kl-pick${pick ? ` kl-pick-${pick.kind}` : ''}`}
                aria-pressed={Boolean(pick)} disabled={!pick && step2.picks.length >= need} onClick={() => onPick(p.slot)}
                aria-label={`${p.name}${pick?.kind === 'touched' ? ', touched' : pick ? ', stepped out of the court' : ''}`}>
                <b>{p.name}</b>
                {pick?.kind === 'out' && <small>↗ out</small>}
              </button>
            );
          })}
        </div>
        <p className="kl-named" role="status">{step2.picks.length} of {need} {need === 1 ? 'touch' : 'touches'} named</p>
        <button type="button" className="se-go" onClick={onDone}>Done</button>
      </section>
    );
  } else if (scoring) {
    pad = (
      <div className={`kl-live ${sides}`}>
        <header className="kl-raid-head">
          <h2>{names[raiding]} raid</h2>
          {view.rules.bonus.enabled && (
            <button type="button" className="se-ctl kl-bonus" aria-pressed={bonus.on}
              title={bonus.ok ? 'Bonus line crossed' : 'Bonus not available this raid'} disabled={!bonus.ok} onClick={onBonus}>Bonus +1</button>
          )}
        </header>
        <div className="kl-group">
          <h3 className="kl-label" id={countId}>Touches · back safe</h3>
          <div className="kl-counts" role="group" aria-label="Quick touch count" aria-describedby={countId}>
            {countKeys.map((k) => (
              <button className="se-ctl kl-count" key={k.key} type="button" disabled={!k.entry} title={k.entry ? effectLine(k.entry, names) : 'Not now'}
                onClick={() => onRecord(k.ruling)}>{k.label}</button>
            ))}
            <button className={`se-ctl kl-count ${expanded ? 'kl-count-back' : 'kl-count-more'}`} type="button"
              disabled={onMat < 3 && !expanded} aria-expanded={expanded} onClick={() => onExpand(!expanded)}>{expanded ? '1 / 2' : '3+'}</button>
          </div>
        </div>
        <div className="kl-group">
          <h3 className="kl-label" id={endingsId}>Or the raid ended</h3>
          <div className="kl-results" role="group" aria-labelledby={endingsId}>
            {endKeys.map((k) => (
              <button key={k.key} type="button" className={`se-ctl kl-result kl-result-${k.key}`} disabled={!k.entry} title={k.hint} onClick={() => onRecord(k.ruling)}>
                {k.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  } else {
    pad = (
      <>
        {view.phase === 'finishReview' && <button type="button" className="se-go" onClick={onFinish}>Finish match</button>}
        {view.phase === 'halfTime' && <button type="button" className="se-go" onClick={onStartHalf}>Start 2nd half</button>}
      </>
    );
  }

  return (
    <div className="sb kb ko kl" style={style} data-team-board="">
      <BoardHeader title={title} subtitle={subtitle} sportId="kabaddi" sportColour="var(--sport-core)" isLive={isLive} onFinish={onFinish} />
      {notice}
      <KabaddiScoreStrip view={view} names={names} clock={clock} halfWord={halfWord} scoring={scoring} flags={flags} flashId={flashId}
        onClock={onClock} />

      <div className="ko-pad">{pad}</div>

      <div className="kl-bar">
        <button type="button" className="se-ctl kl-undo" onClick={onUndo} disabled={!undoable} aria-label="Undo last action" aria-describedby={hintId} title={undoable ? hint : undefined}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 14 4 9l5-5" /><path d="M4 9h11a5 5 0 0 1 0 10h-2" />
          </svg>
          <span>Undo</span>
        </button>
        <span id={hintId} className="sr-only">{undoable ? hint : 'Nothing to undo'}</span>
        <div className="kl-lastraid" role="status" title={lastRaid.full}>
          <span className="kl-label">Last raid</span>
          <b>{lastRaid.word}</b>
        </div>
        <button type="button" className="se-ctl kl-more" aria-label="Match options" aria-haspopup="dialog" aria-expanded={optionsOpen} aria-controls={sheetId}
          onClick={() => setOptionsOpen(true)}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2.2" /><circle cx="12" cy="12" r="2.2" /><circle cx="19" cy="12" r="2.2" /></svg>
          <span>More</span>
        </button>
      </div>
      <BoardOptionsSheet id={sheetId} open={optionsOpen} onClose={() => setOptionsOpen(false)} live={broadcast} onDiscard={onDiscard} rulesSummary={subtitle}>
        {technicals.length > 0 && <p className="sb-sheet-note">Technical points score at once; Undo puts them back.</p>}
        <BoardSheetGroup>
          {technicals.map((t) => (
            <button key={t.team} type="button" className="sb-row ko-row" disabled={!t.entry} onClick={close(() => onTechnical(t.team))}>
              <span>Technical point to {names[t.team]}</span><small>{t.sub}</small>
            </button>
          ))}
        </BoardSheetGroup>
        <BoardSheetGroup>
          {view.timed && <button type="button" className="sb-row" disabled={view.phase !== 'playing' || (view.half === 1 && view.remainingMs > 0)} onClick={close(onTimeUp)}>{view.half === 1 ? 'Call half time' : 'Call full time'}</button>}
          {view.timed && <button type="button" className="sb-row" disabled={!scoring} onClick={close(onClock)}>{view.paused ? 'Resume clock' : 'Pause clock'}</button>}
        </BoardSheetGroup>
      </BoardOptionsSheet>
    </div>
  );
}

KabaddiLiveBoard.propTypes = {
  title: PropTypes.string.isRequired,
  subtitle: PropTypes.string,
  colourStyle: PropTypes.object.isRequired,
  view: PropTypes.object.isRequired,
  names: PropTypes.arrayOf(PropTypes.string).isRequired,
  clock: PropTypes.string.isRequired,
  halfWord: PropTypes.string.isRequired,
  scoring: PropTypes.bool,
  flags: PropTypes.arrayOf(PropTypes.object).isRequired,
  flashId: PropTypes.string,
  isLive: PropTypes.bool,
  raiding: PropTypes.number.isRequired,
  defending: PropTypes.number.isRequired,
  expanded: PropTypes.bool,
  onMat: PropTypes.number.isRequired,
  bonus: PropTypes.shape({ on: PropTypes.bool, ok: PropTypes.bool }).isRequired,
  countKeys: PropTypes.array.isRequired,
  endKeys: PropTypes.array.isRequired,
  step2: PropTypes.object,
  recorded: PropTypes.object,
  lastRaid: PropTypes.shape({ word: PropTypes.string.isRequired, full: PropTypes.string.isRequired }).isRequired,
  technicals: PropTypes.array.isRequired,
  canUndo: PropTypes.bool.isRequired,
  undoHint: PropTypes.string,
  onBonus: PropTypes.func.isRequired,
  onExpand: PropTypes.func.isRequired,
  onRecord: PropTypes.func.isRequired,
  onPick: PropTypes.func.isRequired,
  onMode: PropTypes.func.isRequired,
  onDone: PropTypes.func.isRequired,
  onTechnical: PropTypes.func.isRequired,
  onUndo: PropTypes.func.isRequired,
  onClock: PropTypes.func.isRequired,
  onStartHalf: PropTypes.func.isRequired,
  onTimeUp: PropTypes.func.isRequired,
  onFinish: PropTypes.func.isRequired,
  onDiscard: PropTypes.func.isRequired,
  notice: PropTypes.node,
  broadcast: PropTypes.node,
};
