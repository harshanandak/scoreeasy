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

export default function MonoCricketLiveScore() {
  const navigate = useNavigate();
  const completeProtectedScoring = useScoringCompletion();
  const { sport, id, matchId } = useParams();
  const sportConfig = getSportById(sport || 'cricket');
  const saveTournamentToConvex = useTournamentMatchSync({ sport: sport || 'cricket', matchId });
  const navigateToTournament = () => navigate(`/${sport || 'cricket'}/tournament/${id}`);

  // Core state
  const [tournament, setTournament] = useState(null);
  const [match, setMatch] = useState(null);
  const [format, setFormat] = useState(null);

  // Scoring state
  const [battingTeam, setBattingTeam] = useState(1);
  const [innings, setInnings] = useState(1);
  const [scores, setScores] = useState({
    team1: { runs: 0, balls: 0, wickets: 0, allOut: false },
    team2: { runs: 0, balls: 0, wickets: 0, allOut: false },
  });
  const [history, setHistory] = useState([]);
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
  // Records the latest scoring action; its broadcast snapshot is computed from
  // the COMMITTED state in the effect below (a ball can end an innings and queue
  // the innings switch, which React applies asynchronously).
  const broadcastIntentRef = useRef(null);


  // Load tournament and match
  const { scoringStarted } = useScoringProgress(
    Object.values(scores).some(score => score.balls > 0 || score.runs > 0 || score.wickets > 0),
    false, match?.draftState?.scoringStarted, `${sport}:${id}:${matchId}`,
  );

  useEffect(() => {
    const storageKey = sportConfig?.storageKey || 'se_cricket';
    const tournaments = loadSportTournaments(storageKey);
    const found = tournaments.find(t => t.id === Number(id) || t.id === id);
    if (!found) return;

    let foundMatch = found.matches.find(m => m.id === matchId || m.id === Number(matchId));
    if (!foundMatch) {
      foundMatch = (found.knockoutMatches || []).find(m => m.id === matchId || m.id === Number(matchId));
      if (foundMatch) isKnockoutRef.current = true;
    }
    if (!foundMatch) return;

    if (completion.hydrate(foundMatch, `${sport}:${id}:${matchId}`, () => {
      const destination = `/${sport || 'cricket'}/tournament/${id}`;
      if (completeProtectedScoring) completeProtectedScoring(destination);
      else navigate(destination, { replace: true });
    })) return;
    setTournament(found);
    setMatch(foundMatch);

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
      setFreeHit(foundMatch.draftState.freeHit || false);
      setPendingExtra(foundMatch.draftState.pendingExtra || null);
      setTrialBallUsed(foundMatch.draftState.trialBallUsed || false);
      setSuperOverPhase(foundMatch.draftState.superOverPhase || 'inactive');
      if (foundMatch.draftState.superOver) setSuperOver(foundMatch.draftState.superOver);
      setSuperOverPendingExtra(foundMatch.draftState.superOverPendingExtra || null);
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
    }].slice(-100));
    setHasChanges(true);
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
    setScoreAnimKey(k => k + 1);

    // Clear free hit after this delivery
    if (freeHit) setFreeHit(false);

    // Mark this ball for broadcast; the snapshot is built from committed state in
    // the broadcast effect. Batting side -> letter, value = runs scored.
    broadcastIntentRef.current = { kind: 'point', team: battingTeam === 1 ? 'A' : 'B', value: runs, at: Date.now() };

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
    setScoreAnimKey(k => k + 1);

    // Clear free hit after this delivery
    if (freeHit) setFreeHit(false);

    // Mark this ball for broadcast; a wicket scores 0 runs on the ball.
    broadcastIntentRef.current = { kind: 'point', team: battingTeam === 1 ? 'A' : 'B', value: 0, at: Date.now() };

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
    setScoreAnimKey(k => k + 1);

    // Mark this extra for broadcast; an extra adds 1 run on the ball.
    broadcastIntentRef.current = { kind: 'point', team: battingTeam === 1 ? 'A' : 'B', value: 1, at: Date.now() };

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
      setScoreAnimKey(k => k + 1);
      const key = `team${battingTeam}`;
      // Mirror the runs off this wide/no-ball to spectators — without this the
      // broadcast snapshot (cumulative scores) updates but never re-pushes, so
      // byes/overthrows off an extra would silently desync the live score.
      broadcastIntentRef.current = { kind: 'point', team: battingTeam === 1 ? 'A' : 'B', value: extraRuns, at: Date.now() };
      setScores(prev => ({
        ...prev,
        [key]: { ...prev[key], runs: prev[key].runs + extraRuns },
      }));
    }
    setPendingExtra(null);
  };

  // Skip trial ball (gully cricket)
  const skipTrialBall = () => {
    if (completion.locked) return;
    setTrialBallUsed(true);
  };

  // Undo — restores freeHit state (bug fix 9k)
  const undo = () => {
    if (history.length === 0 || scoringPrompt.isInteractionLocked) return;

    broadcastIntentRef.current = { kind: 'undo', at: Date.now() };
    const last = history[history.length - 1];
    setScores(last.scores);
    setBattingTeam(last.battingTeam);
    setInnings(last.innings);
    setFreeHit(last.freeHit || false);
    setPendingExtra(null);
    setHistory(prev => prev.slice(0, -1));
  };

  // Super Over scoring
  const addSuperOverRuns = (runs) => {
    if (completion.locked) return;
    const now = Date.now();
    if (now - lastClickRef.current < 150) return;
    lastClickRef.current = now;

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
        freeHit,
        pendingExtra,
        trialBallUsed,
        superOverPhase,
        superOver: structuredClone(superOver),
        superOverPendingExtra,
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
      if (isMatchComplete) return;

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
      } else if (key === 'u') {
        undo();
      }
    };

    globalThis.addEventListener('keydown', handleKeyPress);
    return () => globalThis.removeEventListener('keydown', handleKeyPress);
  }, [scores, battingTeam, innings, history, tournament, format, isMatchComplete, pendingExtra, scoringPrompt.isInteractionLocked]);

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
      const destination = `/${sport || 'cricket'}/tournament/${id}`;
      if (completeProtectedScoring) {
        completeProtectedScoring(destination);
      } else {
        navigate(destination, { replace: true });
      }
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
        freeHit,
        pendingExtra,
        trialBallUsed,
        superOverPhase,
        superOver: structuredClone(superOver),
        superOverPendingExtra,
        savedAt: new Date().toISOString(),
      },
    }));
    const ok = saveSportTournament(storageKey, updatedTournament);
    if (!ok) {
      setSaveWarning('Save failed - storage may be full. Export your data.');
    }
  }, [scores, battingTeam, innings, history, freeHit, pendingExtra, trialBallUsed, scoringStarted, superOverPhase, superOver, superOverPendingExtra]);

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
    const intent = broadcastIntentRef.current;
    if (!intent) return;
    broadcastIntentRef.current = null;

    const snapshot = liveSnapshot;
    if (intent.kind === 'undo') {
      liveRef.current.undo({ at: intent.at, snapshot });
    } else {
      liveRef.current.point({ team: intent.team, value: intent.value, at: intent.at, snapshot });
    }
  }, [scores, battingTeam, innings, team1Name, team2Name, showOvers]);

  useEffect(() => {
    if (superOverPhase !== 'result' || completion.committed) return;
    const winner = superOver.team1.runs > superOver.team2.runs ? match?.team1Id
      : superOver.team2.runs > superOver.team1.runs ? match?.team2Id : null;
    if (winner) saveMatch(winner);
  }, [superOverPhase, superOver]);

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
    const soScore = superOver[soTeam];
    const soTarget = superOverPhase === 'team2_batting' ? superOver.team1.runs : null;
    const soDone = soScore.balls >= 6 || soScore.wickets >= 2;

    return (
      <div className="mono-scorer-screen">
        <div className="mono-scorer-shell">
          {saveWarning && (
            <div className="mono-alert mono-alert-danger mb-4">
              {saveWarning}
            </div>
          )}
          <div className="mono-scorer-topbar">
            <span className="text-sm" style={{ color: 'var(--se-color-ink-muted)' }}>Super Over</span>
            <span className="mono-badge mono-badge-live">{soName} batting</span>
          </div>

          <div className="mono-scorer-main-score">
            <p className="text-xs uppercase tracking-widest mb-2" style={{ color: 'var(--se-color-ink-muted)' }}>{soName}</p>
            <p className="mono-scorer-score-value font-bold font-mono mono-score mb-2" style={{ color: 'var(--se-color-ink)' }}>
              {soScore.runs}<span style={{ color: 'var(--se-color-ink-faint)', fontSize: '0.5em' }}>/{soScore.wickets}</span>
            </p>
            <p className="text-sm font-mono" style={{ color: 'var(--se-color-ink-muted)' }}>
              {soScore.balls}/6 balls · {2 - soScore.wickets} wickets left
            </p>
            {soTarget !== null && (
              <p className="text-sm mt-2" style={{ color: 'var(--primary)' }}>
                Target: {soTarget + 1} · Need {Math.max(0, soTarget + 1 - soScore.runs)} from {6 - soScore.balls} balls
              </p>
            )}
          </div>

          {!soDone && (
            superOverPendingExtra ? (
              /* scoreeasy-awy: runs off the wide/no-ball — no legal ball is bowled */
              <div className="mb-4">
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
            <>
              <div className="mono-scorer-run-grid">
                {CRICKET_RUN_VALUES.map(r => (
                  <button key={r} onClick={() => addSuperOverRuns(r)}
                    className={`mono-btn mono-scorer-run-button${r === 4 || r === 6 ? ' mono-scorer-run-button-accent' : ''}`}
                    style={{ touchAction: 'manipulation' }}>
                    {r}
                  </button>
                ))}
              </div>
              <div className="mono-scorer-extra-row">
                <button onClick={() => addSuperOverExtra('wide')} className="mono-btn" style={{ padding: '10px 16px', fontSize: '0.8125rem', touchAction: 'manipulation' }}>
                  Wide (+1)
                </button>
                <button onClick={() => addSuperOverExtra('noBall')} className="mono-btn" style={{ padding: '10px 16px', fontSize: '0.8125rem', touchAction: 'manipulation' }}>
                  No Ball (+1)
                </button>
              </div>
              <button onClick={addSuperOverWicket} className="mono-btn mono-btn-danger w-full"
                style={{ padding: '14px', fontSize: '0.9375rem', touchAction: 'manipulation' }}>
                Wicket
              </button>
            </>
            )
          )}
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
        <BoardOptionsSheet id="cricket-tournament-options" open={optionsOpen} onClose={() => setOptionsOpen(false)} onDiscard={handleDiscard}>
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
              Keyboard: 0-6 = Runs &middot; W = Wicket &middot; E = Extra &middot; U = Undo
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

        {/* Batting team score */}
        <div className="mono-scorer-main-score cricket-hero cricket-aggregate-hero">
          <span className="cricket-mark" aria-hidden="true" />
          <p className="text-xs uppercase tracking-widest mb-2" style={{ color: 'var(--se-color-ink-muted)' }}>
            {currentName} batting
          </p>
          <p key={scoreAnimKey} className="mono-scorer-score-value font-bold font-mono mono-score mono-score-animate mb-2" style={{ color: 'var(--se-color-ink)' }}>
            {currentScore.runs}
            <span style={{ color: 'var(--se-color-ink-faint)', fontSize: '0.5em' }}>/{currentScore.wickets}</span>
          </p>
          <p className="text-sm font-mono mb-1" style={{ color: 'var(--se-color-ink-muted)' }}>
            {oversDisplay} &middot; RR {currentScore.balls > 0 ? calculateRunRate(currentScore.runs, currentScore.balls).toFixed(2) : '0.00'}
          </p>

          {/* Powerplay indicator */}
          {powerplayPhase && (
            <p className="text-xs mt-1" style={{ color: 'var(--primary)' }}>
              {powerplayPhase.label} (Overs {powerplayPhase.start}-{powerplayPhase.end})
            </p>
          )}

          {/* Last Man Stands */}
          {isLastMan && (
            <p className="text-xs mt-1 font-medium" style={{ color: 'var(--se-color-warning)' }}>Last Man Batting</p>
          )}

          {/* Free Hit banner */}
          {freeHit && (
            <div className="mono-row-panel cricket-warning mt-3 mb-1" style={{ padding: '8px 16px', borderColor: 'var(--se-color-warning)', backgroundColor: 'var(--se-color-warning-soft)' }}>
              <p className="text-sm font-bold" style={{ color: 'var(--se-color-warning)' }}>FREE HIT</p>
              <p className="text-xs" style={{ color: 'var(--se-color-ink-muted)' }}>Run Out Only</p>
            </div>
          )}

          {/* Target line */}
          {target !== null && (
            <p className="text-sm mt-2" style={{ color: 'var(--primary)' }}>
              Target: {target + 1} &middot; Need {Math.max(0, target + 1 - currentScore.runs)}
              {totalBalls !== Infinity ? ` from ${totalBalls - currentScore.balls} balls` : ''}
              {totalBalls !== Infinity && totalBalls > currentScore.balls ? ` \u00b7 RRR ${calculateRunRate(Math.max(0, target + 1 - currentScore.runs), totalBalls - currentScore.balls).toFixed(2)}` : ''}
            </p>
          )}


        </div>

        {/* Other team score */}
        <div className="mono-score-mini text-center mb-4" style={{ padding: '12px 16px' }}>
          <p className="text-xs" style={{ color: 'var(--se-color-ink-muted)' }}>
            {otherName}: {otherScore.runs}/{otherScore.wickets}
            {' '}({showOvers ? `${ballsToOvers(otherScore.balls)} ov` : `${otherScore.balls} balls`})
          </p>
        </div>

        <div className="cricket-aggregate-pad">
        {/* Scoring controls */}
        {!isMatchComplete && (
          pendingExtra ? (
            /* scoreeasy-awy: runs off the wide/no-ball — no legal ball is bowled */
            <div className="mb-4">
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
          <>
            <div className="mono-scorer-run-grid">
              {/* Boundaries (4/6) carry the single documented green accent-text
                  emphasis (mono-scorer-run-button-accent), matching the keypad
                  scorers' mono-cricket-key-four/-six. */}
              {CRICKET_RUN_VALUES.map(r => (
                <button
                  key={r}
                  onClick={() => addRuns(r)}
                  disabled={isInningsComplete || scoringPrompt.isInteractionLocked}
                  className={`mono-btn mono-scorer-run-button${r === 4 || r === 6 ? ' mono-scorer-run-button-accent' : ''}`}
                  style={{
                    opacity: isInningsComplete || scoringPrompt.isInteractionLocked ? 0.5 : 1, touchAction: 'manipulation',
                  }}
                >
                  {r}
                </button>
              ))}
            </div>

            <div className="mono-scorer-extra-row">
              <button onClick={() => addExtra('wide')} disabled={isInningsComplete || scoringPrompt.isInteractionLocked} className="mono-btn"
                style={{ padding: '10px 16px', fontSize: '0.8125rem', opacity: isInningsComplete || scoringPrompt.isInteractionLocked ? 0.5 : 1, touchAction: 'manipulation' }}>
                Wide (+1)
              </button>
              <button onClick={() => addExtra('noBall')} disabled={isInningsComplete || scoringPrompt.isInteractionLocked} className="mono-btn"
                style={{ padding: '10px 16px', fontSize: '0.8125rem', opacity: isInningsComplete || scoringPrompt.isInteractionLocked ? 0.5 : 1, touchAction: 'manipulation' }}>
                No Ball (+1)
              </button>
            </div>

            <button onClick={addWicket} disabled={isInningsComplete || scoringPrompt.isInteractionLocked} className="mono-btn mono-btn-danger w-full mb-4"
              style={{ padding: '14px', fontSize: '0.9375rem',
                opacity: isInningsComplete || scoringPrompt.isInteractionLocked ? 0.5 : 1, touchAction: 'manipulation' }}>
              {freeHit ? 'Run Out Only' : 'Wicket'}
            </button>
          </>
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

        </div>
        <BoardBar undoLabel="Undo" canUndo={history.length > 0 && !scoringPrompt.isInteractionLocked}
          undoHint={(() => { const previous = history.at(-1); const score = previous?.scores?.[`team${previous.battingTeam}`]; return score ? `Back to ${ballsToOvers(score.balls)} · ${score.runs}/${score.wickets}` : ''; })()}
          onUndo={undo} sheetId="cricket-tournament-options" sheetOpen={optionsOpen} onMore={() => setOptionsOpen(true)} />
      </div>
    </div>
  );
}
