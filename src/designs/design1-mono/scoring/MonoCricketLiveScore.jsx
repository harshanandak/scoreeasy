import { CricketAggregateHero, CricketOpposition, CricketOverStrip } from './MonoCricketGuidedScorer';
import { summariseOver } from '../../../utils/cricketOverSummary';
import { EARLY_FINISH_MESSAGE } from '../../../utils/matchOutcome';
import { isLimitedOversMatchDecided } from '../../../utils/cricketCalculations';
import { BoardBar, BoardHeader, BoardOptionsSheet } from './BoardShell';
import { useTeamColours } from './useTeamColours';
import { sportIdentity } from '../../../lib/sportIdentity';
import './cricketBoard.css';
import { useWakeLock } from '../../../hooks/useWakeLock';
import { useScoringProgress } from './scoringProgressContext';
import { useMatchCompletion } from '../../../hooks/useMatchCompletion';
import { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { loadSportTournaments, saveSportTournament } from '../../../utils/storage';
import { ballsToOvers, calculateRunRate, getPowerplayPhase, getMaxWickets, getTotalBalls, getCricketFormat, getLimitedOversResult, getNextSuperOverPhase } from '../../../utils/cricketCalculations';
import { migrateCricketFormat } from '../../../utils/formatMigration';
import { getSportById } from '../../../models/sportRegistry';
import { updateMatchInTournament } from '../../../utils/knockoutManager';
import { useTournamentMatchSync } from '../../../hooks/useTournamentMatchSync';
import { CRICKET_RUN_VALUES, isCricketRunKey } from '../../../utils/cricketRunControls';
import { useAppScoringPrompt } from '../components/AppScoringPrompt';
import RouteRecoveryActions from '../components/RouteRecoveryActions';
import { triggerConfetti } from '../utils/confetti';
import { useLiveBroadcast } from '../../../hooks/useLiveBroadcast';
import LiveBroadcastBar from '../live/LiveBroadcastBar';
import { useScoringCompletion } from './scoringCompletionContext';

const isTouchDevice = 'ontouchstart' in globalThis || navigator.maxTouchPoints > 0;

// Haptic feedback helper
const triggerHaptic = (pattern) => {
  if ('vibrate' in navigator) {
    navigator.vibrate(pattern);
  }
};

// Legacy drafts saved history snapshots but no per-ball log. Rebuild an
// approximate ball log from snapshot transitions (snapshot i is the state
// BEFORE ball i+1) so the this-over strip is truthful after a reload;
// deliveries scored from now on append exact entries.
function deriveBallLog(history, scores, battingTeam, innings) {
  const entries = [];
  const states = [...(history || []).map((h) => ({ scores: h.scores, battingTeam: h.battingTeam, innings: h.innings })),
    { scores, battingTeam, innings }];
  for (let i = 0; i < (history || []).length; i++) {
    const before = states[i];
    const after = states[i + 1];
    const key = `team${before.battingTeam}`;
    const b = before.scores?.[key];
    const a = after.scores?.[key];
    if (!b || !a) continue;
    const dRuns = a.runs - b.runs;
    const dBalls = a.balls - b.balls;
    const dWkts = (a.wickets || 0) - (b.wickets || 0);
    const base = { innings: before.innings, battingTeam: before.battingTeam };
    if (dWkts > 0) entries.push({ type: 'wicket', value: 0, ...base });
    else if (dBalls === 0 && dRuns > 0) entries.push({ type: 'extra', extraType: 'wide', value: dRuns, ...base });
    else if (dBalls > 0) entries.push({ type: 'runs', value: dRuns, ...base });
  }
  return entries;
}

function deriveSuperOverBallLog(history, superOver) {
  const entries = [];
  const states = [...(history || []).map((h) => ({ superOver: h.superOver, phase: h.superOverPhase })),
    { superOver, phase: null }];
  for (let i = 0; i < (history || []).length; i++) {
    const before = states[i];
    const after = states[i + 1];
    const key = before.phase === 'team2_batting' ? 'team2' : 'team1';
    const b = before.superOver?.[key];
    const a = after.superOver?.[key];
    if (!b || !a) continue;
    const dRuns = a.runs - b.runs;
    const dBalls = a.balls - b.balls;
    const dWkts = (a.wickets || 0) - (b.wickets || 0);
    const base = { phase: `team${key === 'team1' ? 1 : 2}_batting` };
    if (dWkts > 0) entries.push({ type: 'wicket', value: 0, ...base });
    else if (dBalls === 0 && dRuns > 0) entries.push({ type: 'extra', extraType: 'wide', value: dRuns, ...base });
    else if (dBalls > 0) entries.push({ type: 'runs', value: dRuns, ...base });
  }
  return entries;
}

export default function MonoCricketLiveScore() {
  const navigate = useNavigate();
  const completeProtectedScoring = useScoringCompletion();
  const { sport, id, matchId } = useParams();
  const sportConfig = getSportById(sport || 'cricket');
  const saveTournamentToConvex = useTournamentMatchSync({ sport: sport || 'cricket', matchId });
  const navigateToTournament = () => navigate(`/${sport || 'cricket'}/tournament/${id}`);
  // A completed match lands on the FULL-TIME result screen (Kit Craft finish 2026-12-06).
  // Cancelling or exiting an incomplete match still returns to the bracket.
  const resultPath = `/${sport || 'cricket'}/tournament/${id}/match/${matchId}/result`;
  const completeToResult = () => {
    if (completeProtectedScoring) completeProtectedScoring(resultPath);
    else navigate(resultPath, { replace: true });
  };

  // Core state
  const [tournament, setTournament] = useState(null);
  const [match, setMatch] = useState(null);
  const [format, setFormat] = useState(null);
  // 'loading' until the synchronous local load settles, then 'ready' or
  // 'notfound' (bad tournament/match id) so a stale link shows recovery
  // instead of a permanent "Loading…" (issue #107), matching MonoSetsLiveScore.
  const [loadStatus, setLoadStatus] = useState('loading');

  // Scoring state
  const [battingTeam, setBattingTeam] = useState(1);
  const [innings, setInnings] = useState(1);
  const [scores, setScores] = useState({
    team1: { runs: 0, balls: 0, wickets: 0, allOut: false },
    team2: { runs: 0, balls: 0, wickets: 0, allOut: false },
  });
  const [history, setHistory] = useState([]);
  // Per-ball log for the this-over strip; persisted in the draft and carried
  // inside each history snapshot so Undo restores the exact strip.
  const [ballLog, setBallLog] = useState([]);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const colorA = match?.team1Color || tournament?.teams?.find(t => t.id === match?.team1Id)?.color;
  const colorB = match?.team2Color || tournament?.teams?.find(t => t.id === match?.team2Id)?.color;
  const colourStyle = useTeamColours(colorA, colorB, 'cricket');
  const [hasChanges, setHasChanges] = useState(false);
  const [scoreAnimKey, setScoreAnimKey] = useState(0);

  // Free hit state
  const [freeHit, setFreeHit] = useState(false);

  // Pending extra (scoreeasy-awy): after a wide/no-ball, capture runs scored
  // off that delivery (off the bat or byes) without consuming a legal ball.
  // null | 'wide' | 'noBall'
  const [pendingExtra, setPendingExtra] = useState(null);

  // Trial ball state (gully cricket)
  const [trialBallUsed, setTrialBallUsed] = useState(false);

  // Pending innings switch (replaces setTimeout hack)
  const [pendingInningsSwitch, setPendingInningsSwitch] = useState(false);

  // Super Over state
  const [superOverPhase, setSuperOverPhase] = useState('inactive');
  // States: 'inactive' → 'prompt' → 'team1_batting' → 'team2_batting' → 'result' → ('prompt')
  const [superOver, setSuperOver] = useState({ team1: { runs: 0, balls: 0, wickets: 0 }, team2: { runs: 0, balls: 0, wickets: 0 } });
  // Pending extra for the Super Over (scoreeasy-awy). null | 'wide' | 'noBall'
  const [superOverPendingExtra, setSuperOverPendingExtra] = useState(null);
  // Undo trail for Super Over balls (issue #107): snapshot taken before each
  // Super Over tap, mirroring the main innings history.
  const [superOverHistory, setSuperOverHistory] = useState([]);
  const [superOverBallLog, setSuperOverBallLog] = useState([]);
  const [saveWarning, setSaveWarning] = useState('');
  const completion = useMatchCompletion();
  useWakeLock(Boolean(match && match.status !== 'completed' && !completion.isCompleting));
  const scoringPrompt = useAppScoringPrompt(completion);

  // Debounce ref for rapid clicks
  const lastClickRef = useRef(0);
  // Separate debounce for resolving a pending extra: reset to 0 when an extra is
  // armed so the first (legitimate) follow-up tap always passes, then blocks a
  // rapid double-tap on the same follow-up button (scoreeasy-awy / CodeRabbit).
  const lastExtraResolutionRef = useRef(0);
  const isKnockoutRef = useRef(false);

  // Live broadcast (dkt/b0z/6fj/87d): mirror each ball/undo to the public watch
  // page with the engine-derived snapshot. Additive — localStorage stays
  // authoritative; gated on consent and no-ops when disabled.
  const [liveEnabled, setLiveEnabled] = useState(false);
  const live = useLiveBroadcast({ enabled: liveEnabled });
  const liveRef = useRef(live);
  liveRef.current = live;
  const liveClientMatchId = `${sport || 'cricket'}:${id}:${matchId}`;
  // Records scoring actions for broadcast; snapshots are computed from the
  // COMMITTED state in the effect below (a ball can end an innings and queue
  // the innings switch, which React applies asynchronously). Intents queue
  // with a monotonic sequence number and the effect drains them in order, so
  // rapid balls are never dropped or coalesced by a later tap overwriting a
  // single slot before the effect runs (issue #107).
  const broadcastQueueRef = useRef([]);
  const broadcastSeqRef = useRef(0);
  const [broadcastSeq, setBroadcastSeq] = useState(0);
  const enqueueBroadcast = (intent) => {
    broadcastQueueRef.current.push({ ...intent, seq: ++broadcastSeqRef.current });
    setBroadcastSeq(broadcastSeqRef.current);
  };


  // Load tournament and match
  const { scoringStarted } = useScoringProgress(
    Object.values(scores).some(score => score.balls > 0 || score.runs > 0 || score.wickets > 0),
    false, match?.draftState?.scoringStarted, `${sport}:${id}:${matchId}`,
  );

  useEffect(() => {
    const storageKey = sportConfig?.storageKey || 'se_cricket';
    const tournaments = loadSportTournaments(storageKey);
    const found = tournaments.find(t => t.id === Number(id) || t.id === id);
    if (!found) { setLoadStatus('notfound'); return; }

    let foundMatch = found.matches.find(m => m.id === matchId || m.id === Number(matchId));
    if (!foundMatch) {
      foundMatch = (found.knockoutMatches || []).find(m => m.id === matchId || m.id === Number(matchId));
      if (foundMatch) isKnockoutRef.current = true;
    }
    if (!foundMatch) { setLoadStatus('notfound'); return; }

    if (completion.hydrate(foundMatch, `${sport}:${id}:${matchId}`, () => {
      completeToResult();
    })) return;
    setTournament(found);
    setMatch(foundMatch);
    setLoadStatus('ready');

    // Use match-level format with fallback to knockout/tournament format (bug fix 9b)
    const rawFormat = foundMatch.format || (isKnockoutRef.current && found.knockoutConfig?.format) || found.format || {};
    const migratedFormat = migrateCricketFormat(rawFormat);
    setFormat(migratedFormat);

    // Initialize trial ball state
    if (migratedFormat.trialBall) {
      setTrialBallUsed(false);
    }

    // Initialize from existing score if editing
    if (foundMatch.team1Score && !foundMatch.draftState) {
      setScores({
        team1: { ...foundMatch.team1Score, wickets: foundMatch.team1Score.wickets || 0 },
        team2: { ...foundMatch.team2Score, wickets: foundMatch.team2Score.wickets || 0 },
      });
      if (foundMatch.team2Score && foundMatch.team2Score.balls > 0) {
        setInnings(2);
        setBattingTeam(2);
      }
    }

    // Restore from draft if exists
    if (foundMatch.draftState) {
      setScores(foundMatch.draftState.scores);
      setBattingTeam(foundMatch.draftState.battingTeam);
      setInnings(foundMatch.draftState.innings);
      setHistory(foundMatch.draftState.history || []);
      setBallLog(Array.isArray(foundMatch.draftState.ballLog)
        ? foundMatch.draftState.ballLog
        : deriveBallLog(foundMatch.draftState.history || [], foundMatch.draftState.scores, foundMatch.draftState.battingTeam, foundMatch.draftState.innings));
      setFreeHit(foundMatch.draftState.freeHit || false);
      setPendingExtra(foundMatch.draftState.pendingExtra || null);
      setTrialBallUsed(foundMatch.draftState.trialBallUsed || false);
      setSuperOverPhase(foundMatch.draftState.superOverPhase || 'inactive');
      if (foundMatch.draftState.superOver) setSuperOver(foundMatch.draftState.superOver);
      setSuperOverPendingExtra(foundMatch.draftState.superOverPendingExtra || null);
      setSuperOverHistory(foundMatch.draftState.superOverHistory || []);
      setSuperOverBallLog(Array.isArray(foundMatch.draftState.superOverBallLog)
        ? foundMatch.draftState.superOverBallLog
        : deriveSuperOverBallLog(foundMatch.draftState.superOverHistory || [], foundMatch.draftState.superOver || { team1: { runs: 0, balls: 0, wickets: 0 }, team2: { runs: 0, balls: 0, wickets: 0 } }));
    }
  }, [id, matchId, sport]);

  // Handle pending innings switch via useEffect (bug fix 9j)
  useEffect(() => {
    if (pendingInningsSwitch) {
      setInnings(2);
      setBattingTeam(battingTeam === 1 ? 2 : 1);
      setFreeHit(false);
      setPendingInningsSwitch(false);
    }
  }, [pendingInningsSwitch]);

  // Derived values from format
  const totalBalls = format ? getTotalBalls(format) : Infinity;
  const maxWickets = format ? getMaxWickets(format) : 10;
  const showOvers = !format || format.trackOvers !== false;
  const formatPreset = format?.preset ? getCricketFormat(format.preset) : null;
  const presetLabel = formatPreset?.name || (format?.preset === 'custom' ? 'Custom' : '');
  const hasLoadedMatch = Boolean(tournament && match && format);
  const getTeamName = (teamId) => tournament?.teams?.find(t => t.id === teamId)?.name || 'Unknown';
  const team1Name = hasLoadedMatch ? getTeamName(match.team1Id) : 'Team A';
  const team2Name = hasLoadedMatch ? getTeamName(match.team2Id) : 'Team B';
  const currentKey = `team${battingTeam}`;
  const currentScore = scores[currentKey];
  const currentName = battingTeam === 1 ? team1Name : team2Name;
  const otherName = battingTeam === 1 ? team2Name : team1Name;
  const otherScore = battingTeam === 1 ? scores.team2 : scores.team1;

  const target = hasLoadedMatch && innings === 2
    ? (battingTeam === 2 ? scores.team1.runs : scores.team2.runs)
    : null;

  const isInningsComplete = hasLoadedMatch && (currentScore.balls >= totalBalls || currentScore.wickets >= maxWickets);
  const isTied = innings === 2 && isInningsComplete && scores.team1.runs === scores.team2.runs;
  const isMatchComplete = innings === 2 && (isInningsComplete || (target !== null && currentScore.runs > target));

  useEffect(() => {
    if (isTied && superOverPhase === 'inactive' && format?.totalInnings !== 4) {
      setSuperOverPhase('prompt');
    }
  }, [isTied, superOverPhase, format?.totalInnings]);

  // Derive the handoff from saved scores so reloading during the delay restarts it.
  useEffect(() => {
    const next = getNextSuperOverPhase(superOverPhase, superOver);
    if (!next || completion.committed) return;
    const timeout = setTimeout(() => setSuperOverPhase(next), 300);
    return () => clearTimeout(timeout);
  }, [superOverPhase, superOver, completion]);

  // Powerplay
  const currentOver = scores[`team${battingTeam}`]
    ? Math.floor(scores[`team${battingTeam}`].balls / 6) + 1
    : 1;
  const powerplayPhase = format && showOvers ? getPowerplayPhase(format, currentOver) : null;

  // Save history snapshot
  const saveSnapshot = () => {
    setHistory(prev => [...prev, {
      timestamp: Date.now(),
      scores: structuredClone(scores),
      battingTeam,
      innings,
      freeHit,
      ballLog: structuredClone(ballLog),
    }].slice(-100));
    setHasChanges(true);
  };

  const recordBall = (entry) => {
    setBallLog(prev => [...prev, entry]);
  };

  // Add runs
  const addRuns = (runs) => {
    if (!tournament || !format || scoringPrompt.isInteractionLocked) return;

    const now = Date.now();
    if (now - lastClickRef.current < 150) return;
    lastClickRef.current = now;

    if (runs === 4 || runs === 6) {
      triggerHaptic([50, 50, 50]);
    } else {
      triggerHaptic(50);
    }

    saveSnapshot();
    recordBall({ type: 'runs', value: runs, innings, battingTeam });
    setScoreAnimKey(k => k + 1);

    // Clear free hit after this delivery
    if (freeHit) setFreeHit(false);

    // Mark this ball for broadcast; the snapshot is built from committed state in
    // the broadcast effect. Batting side -> letter, value = runs scored.
    enqueueBroadcast({ kind: 'point', team: battingTeam === 1 ? 'A' : 'B', value: runs, at: Date.now() });

    const key = `team${battingTeam}`;
    setScores(prev => {
      const team = { ...prev[key] };
      team.runs += runs;
      team.balls += 1;

      // Check if innings over (balls exhausted)
      if (team.balls >= totalBalls) {
        team.allOut = false;
        if (innings === 1) {
          setPendingInningsSwitch(true);
        }
      }

      // Check if team 2 chased the target
      if (innings === 2) {
        const target = battingTeam === 2 ? prev.team1.runs : prev.team2.runs;
        if (team.runs > target) {
          // Match won — handled by isMatchComplete
        }
      }

      return { ...prev, [key]: team };
    });
  };

  // Add wicket
  const addWicket = () => {
    if (!tournament || !format || scoringPrompt.isInteractionLocked) return;

    const now = Date.now();
    if (now - lastClickRef.current < 150) return;
    lastClickRef.current = now;

    triggerHaptic([80, 80, 80]);
    saveSnapshot();
    recordBall({ type: 'wicket', value: 0, innings, battingTeam });
    setScoreAnimKey(k => k + 1);

    // Clear free hit after this delivery
    if (freeHit) setFreeHit(false);

    // Mark this ball for broadcast; a wicket scores 0 runs on the ball.
    enqueueBroadcast({ kind: 'point', team: battingTeam === 1 ? 'A' : 'B', value: 0, at: Date.now() });

    const key = `team${battingTeam}`;
    setScores(prev => {
      const team = { ...prev[key] };
      team.wickets += 1;
      team.balls += 1;

      if (team.wickets >= maxWickets) {
        team.allOut = true;
        if (innings === 1) {
          setPendingInningsSwitch(true);
        }
      } else if (team.balls >= totalBalls) {
        team.allOut = false;
        if (innings === 1) {
          setPendingInningsSwitch(true);
        }
      }

      return { ...prev, [key]: team };
    });
  };

  // Add extra (wide/no-ball) — bug fix 9d: trigger free hit on no-ball.
  // scoreeasy-awy: the +1 penalty does NOT consume a legal ball; runs scored
  // off the delivery are then captured via the pending-extra follow-up row.
  const addExtra = (type) => {
    if (!tournament || !format || scoringPrompt.isInteractionLocked) return;

    const now = Date.now();
    if (now - lastClickRef.current < 150) return;
    lastClickRef.current = now;

    triggerHaptic(30);
    saveSnapshot();
    recordBall({ type: 'extra', extraType: type, value: 1, innings, battingTeam });
    setScoreAnimKey(k => k + 1);

    // Mark this extra for broadcast; an extra adds 1 run on the ball.
    enqueueBroadcast({ kind: 'point', team: battingTeam === 1 ? 'A' : 'B', value: 1, at: Date.now() });

    const key = `team${battingTeam}`;
    setScores(prev => ({
      ...prev,
      [key]: { ...prev[key], runs: prev[key].runs + 1 },
    }));

    // No ball triggers free hit if format supports it
    if (type === 'noBall' && format.freeHit) {
      setFreeHit(true);
    }

    // Prompt for runs scored off this delivery (still no legal ball bowled).
    lastExtraResolutionRef.current = 0;
    setPendingExtra(type);
  };

  // Allow exactly one resolution per pending extra: blocks a rapid double-tap on
  // the follow-up run button (which would double-count) without swallowing the
  // first tap, since addExtra resets the ref to 0 when arming the extra.
  const canResolvePendingExtra = () => {
    const now = Date.now();
    if (now - lastExtraResolutionRef.current < 150) return false;
    lastExtraResolutionRef.current = now;
    return true;
  };

  // scoreeasy-awy: record runs scored off a wide/no-ball (off the bat or byes)
  // WITHOUT consuming a legal ball and WITHOUT clearing the free hit. The free
  // hit (set by a no-ball) must persist until the next *legal* delivery.
  const addExtraRuns = (extraRuns) => {
    if (!pendingExtra || scoringPrompt.isInteractionLocked || !canResolvePendingExtra()) return;

    if (extraRuns > 0) {
      triggerHaptic(extraRuns === 4 || extraRuns === 6 ? [50, 50, 50] : 50);
      saveSnapshot();
      // Runs off a wide/no-ball belong to that delivery's pip, not a new ball.
      setBallLog(prev => (prev.length
        ? [...prev.slice(0, -1), { ...prev[prev.length - 1], value: (prev[prev.length - 1].value || 1) + extraRuns }]
        : prev));
      setScoreAnimKey(k => k + 1);
      const key = `team${battingTeam}`;
      // Mirror the runs off this wide/no-ball to spectators — without this the
      // broadcast snapshot (cumulative scores) updates but never re-pushes, so
      // byes/overthrows off an extra would silently desync the live score.
      enqueueBroadcast({ kind: 'point', team: battingTeam === 1 ? 'A' : 'B', value: extraRuns, at: Date.now() });
      setScores(prev => ({
        ...prev,
        [key]: { ...prev[key], runs: prev[key].runs + extraRuns },
      }));
    }
    setPendingExtra(null);
  };

  // Bye / leg-bye — a legal delivery: +1 run and +1 ball, matching the
  // quick-match and Test scorers' one-tap extras (issue #107). A free hit is
  // used up, as for any legal delivery; undo restores via the history snapshot.
  const addBye = (type) => {
    if (!tournament || !format || scoringPrompt.isInteractionLocked || isInningsComplete) return;

    const now = Date.now();
    if (now - lastClickRef.current < 150) return;
    lastClickRef.current = now;

    triggerHaptic(30);
    saveSnapshot();
    recordBall({ type: 'extra', extraType: type, value: 1, innings, battingTeam });
    setScoreAnimKey(k => k + 1);
    if (freeHit) setFreeHit(false);
    enqueueBroadcast({ kind: 'point', team: battingTeam === 1 ? 'A' : 'B', value: 1, at: Date.now() });

    const key = `team${battingTeam}`;
    if (innings === 1 && currentScore.balls + 1 >= totalBalls) setPendingInningsSwitch(true);
    setScores(prev => ({
      ...prev,
      [key]: { ...prev[key], runs: prev[key].runs + 1, balls: prev[key].balls + 1 },
    }));
    void type;
  };

  // Skip trial ball (gully cricket)
  const skipTrialBall = () => {
    if (completion.locked) return;
    setTrialBallUsed(true);
  };

  // Undo — restores freeHit state (bug fix 9k)
  const undo = () => {
    if (history.length === 0 || scoringPrompt.isInteractionLocked) return;

    enqueueBroadcast({ kind: 'undo', at: Date.now() });
    const last = history[history.length - 1];
    setScores(last.scores);
    setBattingTeam(last.battingTeam);
    setInnings(last.innings);
    setFreeHit(last.freeHit || false);
    setPendingExtra(null);
    if (Array.isArray(last.ballLog)) setBallLog(last.ballLog);
    else setBallLog(prev => prev.slice(0, -1));
    setHistory(prev => prev.slice(0, -1));
  };

  // Super Over scoring — each tap snapshots first so Undo can rewind exactly
  // one ball (including a pending-extra resolution), with the same haptics
  // language as the main innings pad (issue #107).
  const saveSuperOverSnapshot = () => {
    setSuperOverHistory(prev => [...prev, {
      superOver: structuredClone(superOver),
      superOverPendingExtra,
      superOverPhase,
      ballLog: structuredClone(superOverBallLog),
    }].slice(-100));
  };

  const recordSuperOverBall = (entry) => {
    setSuperOverBallLog(prev => [...prev, entry]);
  };

  const undoSuperOver = () => {
    if (completion.locked || superOverHistory.length === 0) return;
    triggerHaptic(30);
    const last = superOverHistory[superOverHistory.length - 1];
    setSuperOver(last.superOver);
    setSuperOverPendingExtra(last.superOverPendingExtra || null);
    setSuperOverPhase(last.superOverPhase);
    if (Array.isArray(last.ballLog)) setSuperOverBallLog(last.ballLog);
    else setSuperOverBallLog(prev => prev.slice(0, -1));
    setSuperOverHistory(prev => prev.slice(0, -1));
  };

  const addSuperOverRuns = (runs) => {
    if (completion.locked) return;
    const now = Date.now();
    if (now - lastClickRef.current < 150) return;
    lastClickRef.current = now;

    triggerHaptic(runs === 4 || runs === 6 ? [50, 50, 50] : 50);
    saveSuperOverSnapshot();
    recordSuperOverBall({ type: 'runs', value: runs, phase: superOverPhase });
    const key = superOverPhase === 'team1_batting' ? 'team1' : 'team2';
    setSuperOver(prev => {
      const team = { ...prev[key] };
      team.runs += runs;
      team.balls += 1;

      return { ...prev, [key]: team };
    });
  };

  const addSuperOverWicket = () => {
    if (completion.locked) return;
    const now = Date.now();
    if (now - lastClickRef.current < 150) return;
    lastClickRef.current = now;

    triggerHaptic([80, 80, 80]);
    saveSuperOverSnapshot();
    recordSuperOverBall({ type: 'wicket', value: 0, phase: superOverPhase });
    const key = superOverPhase === 'team1_batting' ? 'team1' : 'team2';
    setSuperOver(prev => {
      const team = { ...prev[key] };
      team.wickets += 1;
      team.balls += 1;

      return { ...prev, [key]: team };
    });
  };

  const addSuperOverExtra = (type) => {
    if (completion.locked) return;
    const now = Date.now();
    if (now - lastClickRef.current < 150) return;
    lastClickRef.current = now;

    triggerHaptic(30);
    saveSuperOverSnapshot();
    recordSuperOverBall({ type: 'extra', extraType: type || 'wide', value: 1, phase: superOverPhase });
    const key = superOverPhase === 'team1_batting' ? 'team1' : 'team2';
    setSuperOver(prev => ({
      ...prev,
      [key]: { ...prev[key], runs: prev[key].runs + 1 },
    }));
    // scoreeasy-awy: capture runs off the delivery (no legal ball consumed).
    lastExtraResolutionRef.current = 0;
    setSuperOverPendingExtra(type || 'wide');
  };

  const addSuperOverExtraRuns = (extraRuns) => {
    if (completion.locked) return;
    if (!superOverPendingExtra || !canResolvePendingExtra()) return;
    if (extraRuns > 0) {
      triggerHaptic(extraRuns === 4 || extraRuns === 6 ? [50, 50, 50] : 50);
      saveSuperOverSnapshot();
      setSuperOverBallLog(prev => (prev.length
        ? [...prev.slice(0, -1), { ...prev[prev.length - 1], value: (prev[prev.length - 1].value || 1) + extraRuns }]
        : prev));
      const key = superOverPhase === 'team1_batting' ? 'team1' : 'team2';
      setSuperOver(prev => ({
        ...prev,
        [key]: { ...prev[key], runs: prev[key].runs + extraRuns },
      }));
    }
    setSuperOverPendingExtra(null);
  };

  // Save draft
  const saveDraft = () => {
    if (scoringPrompt.isInteractionLocked) return;

    const storageKey = sportConfig?.storageKey || 'se_cricket';
    const updatedTournament = updateMatchInTournament(tournament, matchId, m => ({
      ...m,
      status: 'in-progress',
      draftState: {
        scoringStarted,
        scores: structuredClone(scores),
        battingTeam,
        innings,
        history: structuredClone(history.slice(-50)),
        ballLog: structuredClone(ballLog),
        freeHit,
        pendingExtra,
        trialBallUsed,
        superOverPhase,
        superOver: structuredClone(superOver),
        superOverPendingExtra,
        superOverBallLog: structuredClone(superOverBallLog),
        superOverHistory: structuredClone(superOverHistory.slice(-50)),
        savedAt: new Date().toISOString(),
      },
    }));

    const ok = saveSportTournament(storageKey, updatedTournament);
    if (!ok) {
      setSaveWarning('Save failed - storage may be full. Export your data.');
      return;
    }
    setSaveWarning('');
    setHasChanges(false);
    scoringPrompt.scheduleDraftRedirect(navigateToTournament);
  };

  // Keyboard shortcuts
  useEffect(() => {
    if (!tournament || !format) return;
    if (isTouchDevice) return;

    const handleKeyPress = (e) => {
      if (scoringPrompt.isInteractionLocked) return;
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (isMatchComplete || superOverPhase !== 'inactive') return;

      const key = e.key.toLowerCase();
      // While resolving a wide/no-ball, number keys record runs off that
      // delivery (no legal ball); only Undo is also allowed (scoreeasy-awy).
      if (pendingExtra) {
        if (isCricketRunKey(key)) {
          addExtraRuns(Number.parseInt(key, 10));
        } else if (key === 'u') {
          undo();
        }
        return;
      }
      if (isCricketRunKey(key)) {
        addRuns(Number.parseInt(key, 10));
      } else if (key === 'w') {
        addWicket();
      } else if (key === 'e') {
        addExtra('wide');
      } else if (key === 'b') {
        addBye('bye');
      } else if (key === 'u') {
        undo();
      }
    };

    globalThis.addEventListener('keydown', handleKeyPress);
    return () => globalThis.removeEventListener('keydown', handleKeyPress);
  }, [scores, battingTeam, innings, history, tournament, format, isMatchComplete, pendingExtra, superOverPhase, scoringPrompt.isInteractionLocked]);

  // Save match (complete)
  const saveMatch = (winnerOverride, confirmed = false) => {
    confirmed = confirmed === true;
    if (!tournament || !match || (!confirmed && scoringPrompt.isInteractionLocked)) return;
    const decided = Boolean(winnerOverride) || isLimitedOversMatchDecided({ team1Score: scores.team1, team2Score: scores.team2, format, innings, battingSecond: battingTeam });
    if (!decided && !confirmed) {
      scoringPrompt.requestPrompt({ type: 'early-finish', title: 'End match?', message: EARLY_FINISH_MESSAGE, confirmLabel: 'End match', cancelLabel: 'Keep scoring' });
      return;
    }

    if (decided && (scores.team1.balls > 0 || scores.team2.balls > 0)) {
      triggerConfetti();
      triggerHaptic([100, 100, 100, 100, 100]);
    }

    const storageKey = sportConfig?.storageKey || 'se_cricket';

    // Determine winner
    let winner = winnerOverride || null;
    if (!winner) {
      if (scores.team1.runs > scores.team2.runs) winner = match.team1Id;
      else if (scores.team2.runs > scores.team1.runs) winner = match.team2Id;
      else winner = 'tie';
    }
    const completedMatch = {
      ...match,
      status: 'completed',
      battingOrder: [match.team1Id, match.team2Id],
      team1Score: { runs: scores.team1.runs, balls: scores.team1.balls, wickets: scores.team1.wickets, allOut: scores.team1.allOut },
      team2Score: { runs: scores.team2.runs, balls: scores.team2.balls, wickets: scores.team2.wickets, allOut: scores.team2.allOut },
      winner: decided ? winner : null,
      resultType: decided ? 'decided' : 'abandoned',
      format,
      superOver: superOverPhase !== 'inactive' ? superOver : undefined,
    };

    const updatedTournament = updateMatchInTournament(tournament, matchId, m => ({
      ...m,
      team1Score: completedMatch.team1Score,
      team2Score: completedMatch.team2Score,
      battingOrder: completedMatch.battingOrder,
      winner: completedMatch.winner,
      resultType: completedMatch.resultType,
      winDesc: decided ? getLimitedOversResult(completedMatch) : '',
      superOver: completedMatch.superOver,
      status: 'completed',
      draftState: undefined,
      completedAt: new Date().toISOString(),
    }));

    completion.complete(() => {
      const ok = saveSportTournament(storageKey, updatedTournament);
      if (!ok) {
        setSaveWarning('Save failed - storage may be full. Export your data.');
        return false;
      }
      setSaveWarning('');
      saveTournamentToConvex(updatedTournament);
      live.finalize({ resultType: completedMatch.resultType, snapshot: liveSnapshot });
      return true;
    }, () => {
      completeToResult();
    }, 300);
  };

  const handleDiscard = () => {
    scoringPrompt.requestPrompt({
      cancelLabel: 'Keep scoring',
      confirmLabel: 'Discard',
      message: `Delete ${team1Name} v ${team2Name}, ${scores.team1.runs}/${scores.team1.wickets}–${scores.team2.runs}/${scores.team2.wickets}? This can't be undone.`,
      tone: 'danger',
      title: 'Discard match?',
      type: 'discard',
    });
  };

  const confirmPendingPrompt = () => {
    if (scoringPrompt.pendingPrompt?.type === 'early-finish') { scoringPrompt.closePrompt(); saveMatch(undefined, true); return; }
    scoringPrompt.closePrompt();
    if (tournament) {
      const storageKey = sportConfig?.storageKey || 'se_cricket';
      const updatedTournament = updateMatchInTournament(tournament, matchId, m => ({
        ...m,
        status: m.team1Score || m.team2Score || m.winner ? m.status : 'pending',
        draftState: undefined,
      }));
      saveSportTournament(storageKey, updatedTournament);
    }
    navigateToTournament();
  };

  // Continuous auto-save
  useEffect(() => {
    if (completion.committed || !tournament || !match || !format) return;
    if (history.length === 0 && !scoringStarted) return;
    const storageKey = sportConfig?.storageKey || 'se_cricket';
    const updatedTournament = updateMatchInTournament(tournament, matchId, m => ({
      ...m,
      status: 'in-progress',
      draftState: {
        scoringStarted,
        scores: structuredClone(scores),
        battingTeam,
        innings,
        history: structuredClone(history.slice(-50)),
        ballLog: structuredClone(ballLog),
        freeHit,
        pendingExtra,
        trialBallUsed,
        superOverPhase,
        superOver: structuredClone(superOver),
        superOverPendingExtra,
        superOverBallLog: structuredClone(superOverBallLog),
        superOverHistory: structuredClone(superOverHistory.slice(-50)),
        savedAt: new Date().toISOString(),
      },
    }));
    const ok = saveSportTournament(storageKey, updatedTournament);
    if (!ok) {
      setSaveWarning('Save failed - storage may be full. Export your data.');
    }
  }, [scores, battingTeam, innings, history, ballLog, freeHit, pendingExtra, trialBallUsed, scoringStarted, superOverPhase, superOver, superOverPendingExtra, superOverHistory, superOverBallLog]);

  // Broadcast the latest ball/undo AFTER its state commits (§87d snapshot). A ball
  // may end an innings (the innings switch is applied in a later effect pass), so
  // we read the settled scores here. pointsA/pointsB are each team's CUMULATIVE
  // runs — this scorer stores a single per-team accumulator (no innings array)
  // and innings only goes 1->2, so scores.team1/team2.runs are always the totals.
  // currentUnit = current innings; periodLabel is the batting side's live line.
  const batKey = `team${battingTeam}`;
  const batScore = scores[batKey] || { runs: 0, balls: 0, wickets: 0 };
  const batName = battingTeam === 1 ? team1Name : team2Name;
  const shortName = (batName || '').slice(0, 20);
  const oversStr = showOvers ? `${ballsToOvers(batScore.balls)} ov` : `${batScore.balls} balls`;
  const liveSnapshot = {
    pointsA: scores.team1.runs,
    pointsB: scores.team2.runs,
    setsA: 0,
    setsB: 0,
    setScores: [],
    servingTeam: undefined,
    currentUnit: innings,
    periodLabel: `${shortName} ${batScore.runs}/${batScore.wickets} (${oversStr})${target === null ? '' : ` · Target ${target + 1}`}`,
  };

  useEffect(() => {
    if (broadcastQueueRef.current.length === 0) return;
    const pending = broadcastQueueRef.current;
    broadcastQueueRef.current = [];

    const snapshot = liveSnapshot;
    for (const intent of pending) {
      if (intent.kind === 'undo') {
        liveRef.current.undo({ at: intent.at, snapshot });
      } else {
        liveRef.current.point({ team: intent.team, value: intent.value, at: intent.at, snapshot });
      }
    }
    // broadcastSeq is the monotonic trigger: every queued intent bumps it, so
    // the effect runs once per tap batch even when scores state settles in the
    // same commit as a following intent.
  }, [scores, battingTeam, innings, team1Name, team2Name, showOvers, broadcastSeq]);

  useEffect(() => {
    if (superOverPhase !== 'result' || completion.committed) return;
    const winner = superOver.team1.runs > superOver.team2.runs ? match?.team1Id
      : superOver.team2.runs > superOver.team1.runs ? match?.team2Id : null;
    if (winner) saveMatch(winner);
  }, [superOverPhase, superOver]);

  if (loadStatus === 'notfound') {
    return (
      <RouteRecoveryActions
        eyebrow="Scorer recovery"
        title="Match not found"
        message="This scorer link does not match a saved tournament match on this device."
        sportId={sport || 'cricket'}
      />
    );
  }

  if (!tournament || !match || !format) {
    return <div className="min-h-screen px-6 py-10 flex items-center justify-center">
      <p style={{ color: 'var(--se-color-ink-muted)' }}>Loading...</p>
    </div>;
  }

  // Last Man Stands indicator
  const isLastMan = format.lastManStands && currentScore.wickets >= maxWickets - 1 && currentScore.wickets < maxWickets;

  // Trial ball indicator
  const showTrialBall = format.trialBall && !trialBallUsed && innings === 1 && currentScore.balls === 0;

  // Super Over prompt
  if (superOverPhase === 'prompt') {
    return (
      <div className="mono-scorer-screen">
        <div className="mono-scorer-shell text-center" style={{ paddingTop: '80px' }}>
          {saveWarning && (
            <div className="mono-alert mono-alert-danger mb-4">
              {saveWarning}
            </div>
          )}
          <h2 className="text-2xl font-bold mb-4" style={{ color: 'var(--se-color-ink)' }}>Match Tied!</h2>
          <p className="text-sm mb-2" style={{ color: 'var(--se-color-ink-muted)' }}>
            Both teams scored {scores.team1.runs}.
          </p>
          <p className="text-sm mb-8" style={{ color: 'var(--se-color-ink-muted)' }}>Play a Super Over?</p>
          <div className="flex gap-3 justify-center">
            <button
              onClick={() => {
                setSuperOver({ team1: { runs: 0, balls: 0, wickets: 0 }, team2: { runs: 0, balls: 0, wickets: 0 } });
                setSuperOverHistory([]);
                setSuperOverPhase('team1_batting');
              }}
              className="mono-btn-primary"
              style={{ padding: '12px 24px' }}
            >
              Super Over
            </button>
            <button
              onClick={() => saveMatch('tie')}
              className="mono-btn"
              style={{ padding: '12px 24px' }}
            >
              Accept Tie
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Super Over scoring UI
  if (superOverPhase === 'team1_batting' || superOverPhase === 'team2_batting') {
    const soTeam = superOverPhase === 'team1_batting' ? 'team1' : 'team2';
    const soName = superOverPhase === 'team1_batting' ? team1Name : team2Name;
    const soOtherName = superOverPhase === 'team1_batting' ? team2Name : team1Name;
    const soOther = superOverPhase === 'team1_batting' ? superOver.team2 : superOver.team1;
    const soScore = superOver[soTeam];
    const soTarget = superOverPhase === 'team2_batting' ? superOver.team1.runs : null;
    const soDone = soScore.balls >= 6 || soScore.wickets >= 2;
    const soOverSummary = summariseOver(superOverBallLog.filter((e) => e.phase === superOverPhase));
    const soRunsNeeded = soTarget !== null ? Math.max(0, soTarget + 1 - soScore.runs) : null;
    const soBallsLeft = soTarget !== null ? Math.max(0, 6 - soScore.balls) : null;

    return (
      <div className="mono-scorer-screen cricket-board" data-cricket-board="" data-batting={superOverPhase === 'team2_batting' ? 'b' : 'a'} style={colourStyle}>
        <div className="mono-scorer-shell sb crb">
          <h1 className="sr-only">Super Over scorer</h1>
          {saveWarning && (
            <div className="mono-alert mono-alert-danger mb-4">
              {saveWarning}
            </div>
          )}
          {scoringPrompt.renderPrompt(confirmPendingPrompt)}
          <BoardHeader title={`${team1Name} v ${team2Name}`} sportId="cricket"
            subtitle={`Super Over \u00b7 ${soName} batting`}
            isLive={live.isLive} onFinish={() => saveMatch()} />
          <BoardOptionsSheet id="cricket-super-over-options" open={optionsOpen} onClose={() => setOptionsOpen(false)} onDiscard={handleDiscard}
            rulesSummary="Super Over · 6 balls · 2 wickets">
            <LiveBroadcastBar
              broadcast={live}
              descriptor={{
                snapshot: liveSnapshot,
                clientMatchId: liveClientMatchId,
                sport: sport || 'cricket',
                scorecardKind: 'cricket',
                teamA: { name: team1Name, color: colorA },
                teamB: { name: team2Name, color: colorB },
              }}
              enabled={liveEnabled}
              onEnableChange={setLiveEnabled}
            />
          </BoardOptionsSheet>

          <CricketAggregateHero team={soName} runs={soScore.runs} wickets={soScore.wickets}
            scoreClassName="mono-scorer-score-value"
            overs={`${soScore.balls}/6 balls`} rate={`CRR ${soScore.balls > 0 ? calculateRunRate(soScore.runs, soScore.balls).toFixed(2) : '0.00'}`}>
            {soTarget !== null && (
              <div className="ck-hero-chase" data-testid="chase-need">
                <span>NEED <b className="need">{soRunsNeeded}</b> OFF <b>{soBallsLeft}</b></span>
                {soBallsLeft > 0 && (
                  <span>RRR <b>{calculateRunRate(soRunsNeeded, soBallsLeft).toFixed(2)}</b></span>
                )}
                <span className="ck-target">Target {soTarget + 1}</span>
              </div>
            )}
          </CricketAggregateHero>

          <section className="cricket-facts" aria-label="Innings facts">
            <CricketOpposition name={soOtherName}
              score={superOverPhase === 'team2_batting' ? `${soOther.runs}/${soOther.wickets}` : null}
              overs={superOverPhase === 'team2_batting' ? `${soOther.balls}/6 balls` : null} />
            <CricketOverStrip overNumber={1} runs={soOverSummary.runs} pips={soOverSummary.pips}
              emptySlots={Math.max(0, 6 - soOverSummary.legalInOver)} />
          </section>

          {!soDone && (
            superOverPendingExtra ? (
              /* scoreeasy-awy: runs off the wide/no-ball — no legal ball is bowled */
              <div className="mono-cricket-keypad cricket-aggregate-pad mb-4">
                <p className="text-sm text-center mb-2" style={{ color: 'var(--se-color-ink-muted)' }}>
                  Runs off the {superOverPendingExtra === 'noBall' ? 'no ball' : 'wide'} (off the bat or byes)
                </p>
                <div className="mono-scorer-run-grid">
                  {CRICKET_RUN_VALUES.map(r => (
                    <button key={r} onClick={() => addSuperOverExtraRuns(r)}
                      className={`mono-btn mono-scorer-run-button${r === 4 || r === 6 ? ' mono-scorer-run-button-accent' : ''}`}
                      style={{ touchAction: 'manipulation' }}>
                      {r === 0 ? 'None' : `+${r}`}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
            <div className="mono-cricket-keypad cricket-aggregate-pad">
              <div className="mono-cricket-keys">
                {CRICKET_RUN_VALUES.filter((v) => v !== 5).map(r => (
                  <button key={r} onClick={() => addSuperOverRuns(r)}
                    aria-label={r === 4 ? 'Four runs' : r === 6 ? 'Six runs' : `${r} run${r === 1 ? '' : 's'}`}
                    className={`mono-cricket-key${r === 4 ? ' mono-cricket-key-four' : r === 6 ? ' mono-cricket-key-six' : ''}`}
                    style={{ touchAction: 'manipulation' }}>
                    <span>{r}</span>
                    {(r === 4 || r === 6) && <small aria-hidden="true">{r === 4 ? 'FOUR' : 'SIX'}</small>}
                  </button>
                ))}
              </div>
              <div className="mono-cricket-keys mono-cricket-keys-sec">
                <button onClick={() => addSuperOverRuns(5)} aria-label="5 runs" className="mono-cricket-key mono-cricket-key-sec" style={{ touchAction: 'manipulation' }}>5</button>
                <button onClick={() => addSuperOverExtra('wide')} aria-label="Wide (+1)" className="mono-cricket-key mono-cricket-key-sec" style={{ touchAction: 'manipulation' }}>WD</button>
                <button onClick={() => addSuperOverExtra('noBall')} aria-label="No Ball (+1)" className="mono-cricket-key mono-cricket-key-sec" style={{ touchAction: 'manipulation' }}>NB</button>
              </div>
              <div className="mono-cricket-out-line-row">
                <button onClick={addSuperOverWicket} aria-label="Wicket" className="mono-cricket-out-line" style={{ touchAction: 'manipulation' }}>
                  OUT
                </button>
              </div>
            </div>
            )
          )}
          <BoardBar undoLabel="Undo" canUndo={superOverHistory.length > 0 && !completion.locked}
            undoHint="Previous ball"
            onUndo={undoSuperOver} sheetId="cricket-super-over-options" sheetOpen={optionsOpen} onMore={() => setOptionsOpen(true)} />
        </div>
      </div>
    );
  }

  // Super Over result
  if (superOverPhase === 'result') {
    const soWinner = superOver.team1.runs > superOver.team2.runs ? match.team1Id
      : superOver.team2.runs > superOver.team1.runs ? match.team2Id
      : null;

    if (!soWinner) {
      // Still tied — offer another super over
      return (
        <div className="mono-scorer-screen">
          <div className="mono-scorer-shell text-center" style={{ paddingTop: '80px' }}>
            {saveWarning && (
              <div className="mono-alert mono-alert-danger mb-4">
                {saveWarning}
              </div>
            )}
            <h2 className="text-2xl font-bold mb-4" style={{ color: 'var(--se-color-ink)' }}>Super Over Tied!</h2>
            <p className="text-sm mb-8" style={{ color: 'var(--se-color-ink-muted)' }}>
              {team1Name}: {superOver.team1.runs}/{superOver.team1.wickets} · {team2Name}: {superOver.team2.runs}/{superOver.team2.wickets}
            </p>
            <div className="flex gap-3 justify-center">
              <button onClick={() => {
                setSuperOver({ team1: { runs: 0, balls: 0, wickets: 0 }, team2: { runs: 0, balls: 0, wickets: 0 } });
                setSuperOverHistory([]);
                setSuperOverPhase('team1_batting');
              }} className="mono-btn-primary" style={{ padding: '12px 24px' }}>
                Another Super Over
              </button>
              <button onClick={() => saveMatch('tie')} className="mono-btn" style={{ padding: '12px 24px' }}>
                Accept Tie
              </button>
            </div>
          </div>
        </div>
      );
    }

    // A failed result write keeps the terminal draft and lets the scorer retry.
    if (!saveWarning) return null;
    return (
      <div className="mono-scorer-screen">
        <div className="mono-scorer-shell text-center" style={{ paddingTop: '80px' }}>
          <div className="mono-alert mono-alert-danger mb-4">{saveWarning}</div>
          <button onClick={() => saveMatch(soWinner)} className="mono-btn-primary">Save &amp; Return</button>
        </div>
      </div>
    );
  }

  // Format display for overs/balls
  const oversDisplay = showOvers
    ? `${ballsToOvers(currentScore.balls)} ov${format.overs ? ' / ' + format.overs : ''}`
    : `${currentScore.balls} balls${format.maxBalls ? ' / ' + format.maxBalls : ''}`;

  const overSummary = summariseOver(ballLog.filter((e) => e.innings === innings && e.battingTeam === battingTeam));
  const displayOverNumber = currentScore.balls > 0 && currentScore.balls % 6 === 0
    ? currentScore.balls / 6
    : Math.floor(currentScore.balls / 6) + 1;
  const runsNeeded = target !== null ? Math.max(0, target + 1 - currentScore.runs) : null;
  const ballsLeft = target !== null && totalBalls !== Infinity
    ? Math.max(0, totalBalls - currentScore.balls)
    : null;

  return (
    <div className="mono-scorer-screen cricket-board" data-cricket-board="" data-batting={battingTeam === 2 ? 'b' : 'a'} style={colourStyle}>
      <div className="mono-scorer-shell sb crb">
        <h1 className="sr-only">{sportConfig?.name || 'Sport'} match scorer</h1>
        {saveWarning && (
          <div className="mono-alert mono-alert-danger mb-4">
            {saveWarning}
          </div>
        )}
        {scoringPrompt.renderPrompt(confirmPendingPrompt)}
        <BoardHeader title={presetLabel || 'Cricket'} sportColour={sportIdentity('cricket')?.core}
          subtitle={`Innings ${innings} · Over ${ballsToOvers(currentScore.balls)}${target !== null ? ` · Chasing ${target + 1}` : ''}`}
          isLive={live.isLive} onFinish={() => saveMatch()} />
        <BoardOptionsSheet id="cricket-tournament-options" open={optionsOpen} onClose={() => setOptionsOpen(false)} onDiscard={handleDiscard}
          rulesSummary={[presetLabel || 'Cricket', (format?.overs ?? formatPreset?.overs) ? `${format?.overs ?? formatPreset?.overs} overs per innings` : null].filter(Boolean).join(' · ')}>
        {/* Live broadcast control (consent / LIVE indicator / share) */}
        <LiveBroadcastBar
          broadcast={live}
          descriptor={{
            snapshot: liveSnapshot,
            clientMatchId: liveClientMatchId,
            sport: sport || 'cricket',
            scorecardKind: 'cricket',
            teamA: { name: team1Name, color: colorA },
            teamB: { name: team2Name, color: colorB },
          }}
          enabled={liveEnabled}
          onEnableChange={setLiveEnabled}
        />

          {!isTouchDevice && (
            <p className="text-xs mt-3" style={{ color: 'var(--se-color-ink-faint)' }}>
              Keyboard: 0-6 = Runs &middot; W = Wicket &middot; E = Extra &middot; B = Bye &middot; U = Undo
            </p>
          )}
        </BoardOptionsSheet>
        {/* Gully rule indicators */}
        {format.oneTipOneHand && (
          <p className="text-xs text-center mb-2" style={{ color: 'var(--se-color-ink-muted)' }}>One tip one hand active</p>
        )}

        {/* Trial ball banner */}
        {showTrialBall && (
          <div className="mono-alert mono-alert-info text-center mb-4" style={{ padding: '12px 16px' }}>
            <p className="text-sm font-medium" style={{ color: 'var(--primary)' }}>Trial Ball — first delivery doesn't count</p>
            <button
              onClick={skipTrialBall}
              className="mono-btn mt-2"
              style={{ padding: '6px 16px', fontSize: '0.75rem', borderColor: 'var(--primary)', color: 'var(--primary)' }}
            >
              Skip (Trial)
            </button>
          </div>
        )}


        <CricketAggregateHero team={currentName} inning={innings} runs={currentScore.runs} wickets={currentScore.wickets}
          scoreClassName="mono-scorer-score-value"
          overs={oversDisplay} rate={`CRR ${currentScore.balls > 0 ? calculateRunRate(currentScore.runs, currentScore.balls).toFixed(2) : '0.00'}`}
          animationKey={scoreAnimKey}
          tags={<>
            {powerplayPhase && <span className="cricket-moment">{powerplayPhase.label} (Overs {powerplayPhase.start}-{powerplayPhase.end})</span>}
            {isLastMan && <span className="ck-lastman">Last Man Batting</span>}
            {freeHit && <span className="ck-freehit">FREE HIT · Run Out Only</span>}
          </>}>
          {target !== null && (
            <div className="ck-hero-chase" data-testid="chase-need">
              <span>NEED <b className="need">{runsNeeded}</b> OFF <b>{ballsLeft === null ? '\u2013' : ballsLeft}</b></span>
              {ballsLeft !== null && ballsLeft > 0 && (
                <span>RRR <b>{calculateRunRate(runsNeeded, ballsLeft).toFixed(2)}</b></span>
              )}
              <span className="ck-target">Target {target + 1}</span>
            </div>
          )}
        </CricketAggregateHero>

        <section className="cricket-facts" aria-label="Innings facts">
          <CricketOpposition name={otherName} score={innings === 2 ? `${otherScore.runs}/${otherScore.wickets}` : null}
            overs={innings === 2 ? (showOvers ? `${ballsToOvers(otherScore.balls)} ov` : `${otherScore.balls} balls`) : null} />
          <CricketOverStrip overNumber={displayOverNumber} runs={overSummary.runs} pips={overSummary.pips}
            emptySlots={Math.max(0, 6 - overSummary.legalInOver)} ballsLabel={!showOvers} />
        </section>

        {/* Scoring controls */}
        {!isMatchComplete && (
          pendingExtra ? (
            /* scoreeasy-awy: runs off the wide/no-ball — no legal ball is bowled */
            <div className="mono-cricket-keypad cricket-aggregate-pad mb-4">
              <p className="text-sm text-center mb-2" style={{ color: 'var(--se-color-ink-muted)' }}>
                Runs off the {pendingExtra === 'noBall' ? 'no ball' : 'wide'} (off the bat or byes)
              </p>
              <div className="mono-scorer-run-grid">
                {CRICKET_RUN_VALUES.map(r => (
                  <button
                    key={r}
                    onClick={() => addExtraRuns(r)}
                    disabled={scoringPrompt.isInteractionLocked}
                    className={`mono-btn mono-scorer-run-button${r === 4 || r === 6 ? ' mono-scorer-run-button-accent' : ''}`}
                    style={{ opacity: scoringPrompt.isInteractionLocked ? 0.5 : 1, touchAction: 'manipulation' }}
                  >
                    {r === 0 ? 'None' : `+${r}`}
                  </button>
                ))}
              </div>
            </div>
          ) : (
          <div className="mono-cricket-keypad cricket-aggregate-pad">
            {/* Shared keypad with the Test/quick scorers (issue #107): primary
                runs 0-6 (5 sits in the secondary row), boundaries carry the
                FOUR/SIX micro-labels in the green accent text. The micro-label
                is aria-hidden so each key's accessible name stays its run value;
                extras keep their full "Wide (+1)" names for assistive tech. */}
            <div className="mono-cricket-keys">
              {CRICKET_RUN_VALUES.filter((v) => v !== 5).map(r => (
                <button
                  key={r}
                  onClick={() => addRuns(r)}
                  disabled={isInningsComplete || scoringPrompt.isInteractionLocked}
                  className={`mono-cricket-key${r === 4 ? ' mono-cricket-key-four' : r === 6 ? ' mono-cricket-key-six' : ''}`}
                  style={{ touchAction: 'manipulation' }}
                >
                  <span>{r}</span>
                  {(r === 4 || r === 6) && <small aria-hidden="true">{r === 4 ? 'FOUR' : 'SIX'}</small>}
                </button>
              ))}
            </div>

            <div className="mono-cricket-keys mono-cricket-keys-sec">
              <button onClick={() => addRuns(5)} disabled={isInningsComplete || scoringPrompt.isInteractionLocked} className="mono-cricket-key mono-cricket-key-sec" style={{ touchAction: 'manipulation' }}>5</button>
              <button onClick={() => addExtra('wide')} disabled={isInningsComplete || scoringPrompt.isInteractionLocked} aria-label="Wide (+1)" className="mono-cricket-key mono-cricket-key-sec" style={{ touchAction: 'manipulation' }}>WD</button>
              <button onClick={() => addExtra('noBall')} disabled={isInningsComplete || scoringPrompt.isInteractionLocked} aria-label="No Ball (+1)" className="mono-cricket-key mono-cricket-key-sec" style={{ touchAction: 'manipulation' }}>NB</button>
              <button onClick={() => addBye('bye')} disabled={isInningsComplete || scoringPrompt.isInteractionLocked} aria-label="Bye (+1)" className="mono-cricket-key mono-cricket-key-sec" style={{ touchAction: 'manipulation' }}>BYE</button>
              <button onClick={() => addBye('legBye')} disabled={isInningsComplete || scoringPrompt.isInteractionLocked} aria-label="Leg-bye (+1)" className="mono-cricket-key mono-cricket-key-sec" style={{ touchAction: 'manipulation' }}>LB</button>
            </div>

            <div className="mono-cricket-out-line-row">
              <button onClick={addWicket} disabled={isInningsComplete || scoringPrompt.isInteractionLocked} aria-label="Wicket" className="mono-cricket-out-line" style={{ touchAction: 'manipulation' }}>
                {freeHit ? 'Run Out Only' : 'OUT'}
              </button>
            </div>
          </div>
          )
        )}

        {/* Innings complete message */}
        {isInningsComplete && !isMatchComplete && (
          <div className="cricket-inning-handoff text-center mb-6 py-4" style={{ borderTop: '1px solid var(--se-color-line)', borderBottom: '1px solid var(--se-color-line)' }}>
            <p className="text-sm font-medium" style={{ color: 'var(--primary)' }}>End of Innings</p>
            <p className="text-xs mt-1" style={{ color: 'var(--se-color-ink-muted)' }}>
              {currentName}: {currentScore.runs}/{currentScore.wickets}
              {' '}({showOvers ? ballsToOvers(currentScore.balls) : `${currentScore.balls} balls`})
            </p>
          </div>
        )}
        <BoardBar undoLabel="Undo" canUndo={history.length > 0 && !scoringPrompt.isInteractionLocked}
          undoHint={(() => { const previous = history.at(-1); const score = previous?.scores?.[`team${previous.battingTeam}`]; return score ? `Back to ${ballsToOvers(score.balls)} · ${score.runs}/${score.wickets}` : ''; })()}
          onUndo={undo} sheetId="cricket-tournament-options" sheetOpen={optionsOpen} onMore={() => setOptionsOpen(true)} />
      </div>
    </div>
  );
}
