import { createPeriodMatch, applyPeriodAction, undoPeriodAction, periodTotals, periodResultDecided, supportsGoalPeriods, periodPreset, freezePeriodMatch, periodPlayedSeconds, periodSnapshot } from '../../utils/goalsPeriods';
import { useGoalsPeriodClock } from '../../hooks/useGoalsPeriodClock';
import GoalsPeriodControls from './scoring/GoalsPeriodControls';
import { getQuickCricketTransition } from '../../utils/cricketCalculations';
import { recordMatchOutcome, EARLY_FINISH_MESSAGE } from '../../utils/matchOutcome';
import { isSetsMatchDecided } from '../../utils/quickMatchSets';
import { isGoalsMatchDecided } from '../../utils/goalsScoring';
import { isLimitedOversMatchDecided } from '../../utils/cricketCalculations';
import { kabaddiSnapshot, kabaddiUpdates } from '../../utils/kabaddiBroadcast';
import { raidStory } from '../../utils/kabaddiLiveModel';
import KabaddiLive from './scoring/KabaddiLiveBoard';
import { createKabaddiMatch, matchTotals, persistKabaddiDraft, resolveKabaddiFinishState, restoreKabaddiMatch } from '../../utils/kabaddiQuickMatch';
import { isKabaddiMigrationBackup, kabaddiMigrationBackupKey, migrateLegacyKabaddiBackups } from '../../utils/kabaddiMigrationBackups';
import { finish as finishKabaddi } from '../../utils/kabaddiEngine';
import { kabaddiRulesLine } from '../../utils/kabaddiRules';
import { KabaddiFirstRaid, KabaddiGameStep, KabaddiRulesStep } from './kit/KabaddiSetup';
import { SetsRulesStep, TennisRulesStep } from './kit/SetsSetup';
import { CricketRulesStep } from './kit/CricketSetup';
import { GoalsGameStep, GoalsRulesStep } from './kit/GoalsSetup';
import { resolveKabaddiRules } from '../../utils/kabaddiRules';
import { BoardBar, BoardHeader, BoardOptionsSheet } from './scoring/BoardShell';
import './scoring/cricketBoard.css';
import { useScoringProgress } from './scoring/scoringProgressContext';
import { isCompletedMatch, useMatchCompletion } from '../../hooks/useMatchCompletion';
import { useState, useRef, useEffect } from 'react';
import PropTypes from 'prop-types';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from 'convex/react';
import { api } from '../../../convex/_generated/api';
import { OVERS_PRESETS, CRICKET_FORMATS, buildCricketFormat, ballsToOvers, calculateRunRate, getPowerplayPhase, getCricketFormat } from '../../utils/cricketCalculations';
import BackArrow from './components/BackArrow';
import { validateSingleSetScore } from '../../utils/volleyballCalculations';
import { clearData, saveData, loadData, loadQuickMatch, saveQuickMatch } from '../../utils/storage';
import { createQuickMatchId, getQuickMatchDraftKey, migrateQuickMatchDraft } from '../../utils/quickMatchDrafts';
import { loadQuickMatchDrafts } from '../../utils/appEntry';
import { inProgressTimestamp } from '../../utils/inProgressMatch';
import { getSportById, isTeamColourSport } from '../../models/sportRegistry';
import { DEFAULT_TEAM_COLOURS, normaliseHex } from '../../lib/teamColour';
import TeamColourPicker from './TeamColourPicker';
import { useTeamColours } from './scoring/useTeamColours';
import TeamSetsBoard from './scoring/TeamSetsBoard';
import TeamGoalsBoard from './scoring/TeamGoalsBoard';
import { useTimer } from '../../hooks/useTimer';
import AppLoading from '../../components/AppLoading';
import { getSportDefaults, applyStandardDefaults } from '../../utils/sportDefaults';
import { useAuth } from '../../hooks/useAuth';
import { useMatchSync, buildQuickMatchClientId } from '../../hooks/useMatchSync';
import MatchSyncStatus from './components/MatchSyncStatus';
import { useDebounce } from '../../hooks/useDebounce';
import { useLiveBroadcast } from '../../hooks/useLiveBroadcast';
import LiveBroadcastBar from './live/LiveBroadcastBar';
import PlayerSearchInput from './components/PlayerSearchInput';
import { cloneSetsSnapshot } from '../../utils/cloneSetsSnapshot';
import { applySetPoint, getBestOfResultScore, getSetPointState, getSetWinRule, isSetComplete } from '../../utils/quickMatchSets';
import { broadcastServer, endChangeDue, firstServerForSet, freezeSetsFormat, serveAfterPoint, supportsSetsRules, applySetsPreset } from '../../models/setsRules';
import { ServerChoice } from './scoring/SetsRulesControls';
import { useWakeLock } from '../../hooks/useWakeLock';
import KitFinish from './kit/KitFinish';
import KitFinishDetails, { finishHasDetails } from './kit/KitFinishDetails';
import MonoSheet from './components/MonoSheet';
import { finishFromQuickResult, formatDuration, quickCricketMaxWickets } from './kit/finishModel';
import { getSetupStartLabel } from '../../utils/startActions';
import { KitWash, GoArrow } from './kit/KitParts';
import { KitSegmented, KitStepper } from './kit/KitSetupParts';
import { KitChoiceGrid } from './kit/KitFormControls';
import TeamCards from './kit/TeamCards';
import RulesRow from './kit/RulesRow';
import { LastCustomSetup, SetupStepper } from './kit/SetupSteps';
import { clearSetupPrefs, loadSetupPrefs, saveSetupPrefs, loadCustomSetup, saveCustomSetup, withoutSetupToss } from '../../utils/setupPrefs';
import {
  isCustomSetup,
  setupSourcePreset,
  matchesSetupPreset,
  setupRuleValues,
  applyFormatChoice,
  applyGoalsDetail,
  describeFormatChoices,
  formatChoices,
  goalsDetail,
  selectedFormatChoice,
  setupRulesLine,
} from './kit/setupFormats';
import { sportIdentity, sportIdentityVars } from '../../lib/sportIdentity';
import { CRICKET_RUN_VALUES } from '../../utils/cricketRunControls';
import { buildTennisQuickDraft, getTennisQuickDraftKey } from '../../utils/tennisQuickMatch';
import {
  correctionImpact,
  endMatchImpact,
  scoreImpact,
  warningImpact,
} from '../../mobile/haptics';

// Generic confirm dialog. Defaults reproduce the original "End match?" copy/ids
// byte-for-byte, so existing end-match usage is unchanged; a distinct idPrefix
// lets a second instance (e.g. Discard) mount without duplicate DOM ids.
function ConfirmDialog({
  onCancel,
  onConfirm,
  idPrefix = 'end-match',
  eyebrow = 'Match control',
  title = 'End match?',
  message = 'This will finish the current match and save the result.',
  cancelLabel = 'Keep scoring',
  confirmLabel = 'End match',
  // 'danger' when confirming destroys data (Discard): the confirm button takes the danger fill.
  tone = 'primary',
  // Optional: a board-specific skin on the backdrop, and the score the action applies to.
  className = '',
  summary = null,
}) {
  const cancelButtonRef = useRef(null);
  const onCancelRef = useRef(onCancel);

  useEffect(() => {
    onCancelRef.current = onCancel;
  }, [onCancel]);

  useEffect(() => {
    cancelButtonRef.current?.focus();

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancelRef.current();
      }
    };

    globalThis.addEventListener('keydown', handleKeyDown);
    return () => {
      globalThis.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleBackdropPointerDown = (event) => {
    if (event.target === event.currentTarget) {
      onCancel();
    }
  };

  return (
    <div
      className={className ? `app-confirm-backdrop ${className}` : 'app-confirm-backdrop'}
      role="presentation"
      onMouseDown={handleBackdropPointerDown}
      onTouchStart={handleBackdropPointerDown}
    >
      <section
        className="app-confirm-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${idPrefix}-title`}
        aria-describedby={`${idPrefix}-message`}
      >
        <p className="app-confirm-eyebrow">{eyebrow}</p>
        <h2 id={`${idPrefix}-title`} className="app-confirm-title">{title}</h2>
        <p id={`${idPrefix}-message`} className="app-confirm-message">
          {message}
        </p>
        {summary}
        <div className="app-confirm-actions">
          <button
            type="button"
            ref={cancelButtonRef}
            onClick={onCancel}
            className="app-confirm-secondary"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`app-confirm-primary${tone === 'danger' ? ' app-confirm-danger' : ''}`}
          >
            {confirmLabel}
          </button>
        </div>
      </section>
    </div>
  );
}

function ScoringStatusStrip({ label, value, lastAction }) {
  // Always render the polite live region (even when empty) so the FIRST action is
  // announced — a live region must already be in the DOM before its content
  // changes. Collapse the visible chrome when there's nothing to show.
  const hasContent = Boolean(label || lastAction);

  return (
    <div
      className={hasContent ? 'mono-score-mini mb-4 flex items-center justify-between gap-3' : undefined}
      style={hasContent ? { padding: '10px 12px' } : undefined}
      aria-live="polite"
    >
      {label ? (
        <div>
          <p className="text-[10px] uppercase tracking-widest" style={{ color: 'var(--se-color-ink-muted)' }}>{label}</p>
          <p className="text-sm font-medium" style={{ color: 'var(--se-color-ink)' }}>{value}</p>
        </div>
      ) : <span />}
      {lastAction && (
        <p className="text-xs text-right" style={{ color: 'var(--se-color-ink-muted)' }}>
          Last: {lastAction}
        </p>
      )}
    </div>
  );
}

// Correction = the one action the score pad can't do (the pad already adds +1).
function CorrectionControls({ teamName, onMinus }) {
  return (
    <div className="mt-2 flex justify-center">
      <button
        type="button"
        onClick={onMinus}
        className="mono-correct"
        aria-label={`Subtract one from ${teamName}`}
      >
        &minus;1
      </button>
    </div>
  );
}

CorrectionControls.propTypes = {
  teamName: PropTypes.string.isRequired,
  onMinus: PropTypes.func.isRequired,
};

function UndoIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h11a5 5 0 0 1 0 10h-2" />
    </svg>
  );
}

// One shared bottom bar for every scorer: [Undo · Swap · Discard · Finish].
// Saving is automatic; Finish ends the match (with confirm), Discard drops it.
function ThumbActionBar({ canUndo, onUndo, onSwap, onDiscard, onEnd }) {
  return (
    <div className="mono-scorer-control-strip mono-quick-action-strip">
      <div className="mono-quick-action-row">
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          className="mono-btn mono-quick-undo"
          aria-label="Undo last action"
          title="Undo last action"
          style={{ color: canUndo ? 'var(--se-color-ink)' : 'var(--se-color-ink-faint)' }}
        >
          <UndoIcon />
        </button>
        {onSwap ? (
          <button type="button" onClick={onSwap} className="mono-btn">
            Swap
          </button>
        ) : null}
        {onDiscard ? (
          <button type="button" onClick={onDiscard} className="mono-btn">
            Discard
          </button>
        ) : null}
        {onEnd ? (
          <button type="button" onClick={onEnd} className="mono-btn" style={{ color: 'var(--primary)' }}>
            Finish
          </button>
        ) : null}
      </div>
    </div>
  );
}

function EndMatchButton({ onEnd }) {
  return (
    <button type="button" onClick={onEnd} className="mono-scorer-end-chip" aria-label="End Match">
      End
    </button>
  );
}

ThumbActionBar.propTypes = {
  canUndo: PropTypes.bool,
  onUndo: PropTypes.func.isRequired,
  onSwap: PropTypes.func,
  onDiscard: PropTypes.func,
  onEnd: PropTypes.func,
};

EndMatchButton.propTypes = {
  onEnd: PropTypes.func.isRequired,
};

// Scoring-phase notice. The "resumed" info reads as an in-flow status line; real
// save errors and end-match validation keep a proper alert box. Tone is derived
// from the message so the save/end logic sites stay untouched.
function ScoringNotice({ message }) {
  if (!message) return null;
  const tone = message.startsWith('Resumed')
    ? 'info'
    : message.includes('cannot end tied')
      ? 'warning'
      : 'danger';
  if (tone === 'info') {
    return (
      <p className="mono-scorer-note" role="status" aria-live="polite" aria-atomic="true">{message}</p>
    );
  }
  return (
    <div className={`mono-alert mb-4 ${tone === 'warning' ? 'mono-alert-warning' : 'mono-alert-danger'}`} role="alert">
      {message}
    </div>
  );
}

ScoringNotice.propTypes = {
  message: PropTypes.string,
};

// CrickHeroes-style "this over" summary, derived from the existing per-delivery log (no new storage).
function cricketOverSummary(history, innings, battingTeam) {
  const inn = history.filter((h) => h.innings === innings && h.battingTeam === battingTeam);
  const extraLabel = { wide: 'Wd', noBall: 'Nb', bye: 'B', legBye: 'Lb' };
  let cur = [];
  let last = [];
  let curRuns = 0;
  let lastRuns = 0;
  let legal = 0;
  let completedOvers = 0;
  for (const d of inn) {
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
      if (legal === 6) {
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
    legalInOver: showingCompleted ? 6 : legal,
    lastEntry: inn.length > 0 ? inn[inn.length - 1] : null,
  };
}

function getWinnerName(score1, score2, team1Name, team2Name, tiedName = 'Tie') {
  if (score1 > score2) return team1Name;
  if (score2 > score1) return team2Name;
  return tiedName;
}

function getRestoredTimerElapsed(draft) {
  const savedElapsed = Math.max(0, Number(draft?.timerElapsed) || 0);
  const savedAt = Date.parse(draft?.updatedAt || '');
  if (!Number.isFinite(savedAt)) return savedElapsed;

  return savedElapsed + Math.max(0, Math.floor((Date.now() - savedAt) / 1000));
}

export default function MonoQuickMatch() {
  const navigate = useNavigate();
  const location = useLocation();
  const { sport, matchId: routeMatchId } = useParams();
  const [searchParams] = useSearchParams();
  const preselectedFormat = searchParams.get('format');
  const resultMatchId = searchParams.get('result');
  // Reopened (from History or a shared link) vs just finished: an explicit flag, not the
  // address. Tennis and Test quick matches finish by navigating to ?result=, so the address
  // alone cannot tell a fresh result from a reopened one.
  const reopenedResult = location.state?.reopened === true;
  // The canonical resumable URL is /<sport>/quick/live/<matchId>; the legacy
  // /<sport>/quick?resume=<id> spelling restores the same per-matchId draft.
  const resumeMatchId = searchParams.get('resume') ?? routeMatchId ?? null;
  const startNewMatch = location.state?.newMatch === true || Array.isArray(location.state?.teams);
  const sportConfig = getSportById(sport);
  const engine = sportConfig?.engine || 'goals';
  const isCricket = engine === 'custom-cricket';
  const isTennis = sport === 'tennis';
  const isGoals = engine === 'goals';
  const isKabaddi = sport === 'kabaddi';

  const timer = useTimer();
  const startedAtRef = useRef(null);

  const [phase, setPhase] = useState(() => (
    // A restore/result address must never paint the setup screen before the
    // restore effect runs: refreshing a live match or a result would flash
    // "What are you playing?" first. Start restoring and show loading until
    // the effect settles into scoring, result, or (no draft) setup.
    (resumeMatchId || resultMatchId) && !startNewMatch ? 'restoring' : 'setup'
  )); // setup | restoring | scoring | result
  const [restoredScoringStarted, setRestoredScoringStarted] = useState(false);
  const visible = true; // always visible; no fade-in needed for quick match
  // Setup is one screen; the rules editor (cricket Gully/Custom, sets points) opens over it.
  const [rulesOpen, setRulesOpen] = useState(false);
  const [sidesSwapped, setSidesSwapped] = useState(false); // flip left/right teams for referee scoring
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [showInningsBreak, setShowInningsBreak] = useState(false);
  const endMatchTriggerRef = useRef(null);
  const [servingTeam, setServingTeam] = useState(1);
  const [lastAction, setLastAction] = useState('');

  // Debounce ref for rapid clicks
  const lastClickRef = useRef(0);

  // Setup state
  const initialPreset = isCricket && preselectedFormat
    ? (CRICKET_FORMATS.find(f => f.id === preselectedFormat)?.id || 'T20')
    : 'T20';
  const initialFormatMode = isCricket && preselectedFormat
    ? (CRICKET_FORMATS.find(f => f.id === preselectedFormat)?.customizable ? 'custom' : 'standard')
    : 'standard';
  const [formatMode, setFormatMode] = useState(initialFormatMode);
  const [cricketPreset, setCricketPreset] = useState(initialPreset);
  const wizardTeams = Array.isArray(location.state?.teams) ? location.state.teams : null;
  const [team1Name, setTeam1Name] = useState(wizardTeams?.[0] || 'Team A');
  const [team2Name, setTeam2Name] = useState(wizardTeams?.[1] || 'Team B');
  // Direction E: each team's colour owns its half of the board, for sports that opt in.
  // A Home Rematch hands over the saved pair; only plain hex survives, else the default pair.
  const wizardColours = Array.isArray(location.state?.colours) ? location.state.colours : null;
  // Remembered on this device: colours and format per sport (never names). A Rematch's colours win.
  const [remembered, setRemembered] = useState(() => (sport ? loadSetupPrefs(sport) : null));
  const [team1Color, setTeam1Color] = useState(() => normaliseHex(wizardColours?.[0]) ?? remembered?.colours?.[0] ?? DEFAULT_TEAM_COLOURS.a);
  const [team2Color, setTeam2Color] = useState(() => normaliseHex(wizardColours?.[1]) ?? remembered?.colours?.[1] ?? DEFAULT_TEAM_COLOURS.b);
  const [setupStep, setSetupStep] = useState(0);
  const [customSetupSource, setCustomSetupSource] = useState(null);
  const lastCustomSetup = loadCustomSetup(sport);
  const teamColourOn = isTeamColourSport(sport);
  const teamColourStyle = useTeamColours(team1Color, team2Color, sport);
  const [saveWarning, setSaveWarning] = useState('');
  const completion = useMatchCompletion();
  const cricketScoresRef = useRef(null);

  // The "resumed your match" info is a transient toast — auto-dismiss it shortly
  // after it appears. Real save errors / end-match validation messages are NOT
  // dismissed here; they persist until the user resolves them.
  useEffect(() => {
    if (saveWarning && saveWarning.startsWith('Resumed')) {
      const dismissTimer = setTimeout(() => setSaveWarning(''), 3300);
      return () => clearTimeout(dismissTimer);
    }
    return undefined;
  }, [saveWarning]);

  // Auth + Convex integration for match saving
  const { isAuthenticated, user, clerkUser, cloudAuthAvailable } = useAuth();

  // Referee toggle (only for referee/both roles)
  const showRefereeOption = isAuthenticated && (user?.role === 'referee' || user?.role === 'both');
  const [isRefereeing, setIsRefereeing] = useState(user?.role === 'referee');

  // Team search (autocomplete suggestions for authenticated users)
  const debouncedTeam1 = useDebounce(team1Name, 300);
  const debouncedTeam2 = useDebounce(team2Name, 300);
  const [showTeam1Suggestions, setShowTeam1Suggestions] = useState(false);
  const [showTeam2Suggestions, setShowTeam2Suggestions] = useState(false);
  const team1Ref = useRef(null);
  const team2Ref = useRef(null);

  const team1Results = useQuery(
    api.teams.search,
    isAuthenticated && showTeam1Suggestions && debouncedTeam1.length >= 2
      ? { sport, prefix: debouncedTeam1 }
      : 'skip'
  );
  const team2Results = useQuery(
    api.teams.search,
    isAuthenticated && showTeam2Suggestions && debouncedTeam2.length >= 2
      ? { sport, prefix: debouncedTeam2 }
      : 'skip'
  );

  // Sort team results by matchCount descending
  const sortedTeam1 = (team1Results || []).slice().sort((a, b) => b.matchCount - a.matchCount);
  const sortedTeam2 = (team2Results || []).slice().sort((a, b) => b.matchCount - a.matchCount);

  // Convex useQuery returns undefined while in-flight and [] when it finishes with
  // no matches; both collapsed to "render nothing" before. Split them so the
  // dropdown can show a "Searching…" affordance and an explicit empty state.
  const team1Querying = isAuthenticated && showTeam1Suggestions && debouncedTeam1.length >= 2;
  const team1Loading = team1Querying && team1Results === undefined;
  const team1Empty = team1Querying && team1Results !== undefined && sortedTeam1.length === 0;
  const team2Querying = isAuthenticated && showTeam2Suggestions && debouncedTeam2.length >= 2;
  const team2Loading = team2Querying && team2Results === undefined;
  const team2Empty = team2Querying && team2Results !== undefined && sortedTeam2.length === 0;

  // Close team suggestion dropdowns on outside click
  useEffect(() => {
    function handleClick(e) {
      if (team1Ref.current && !team1Ref.current.contains(e.target)) setShowTeam1Suggestions(false);
      if (team2Ref.current && !team2Ref.current.contains(e.target)) setShowTeam2Suggestions(false);
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  // Team player rosters (optional tagging)
  const [team1Players, setTeam1Players] = useState([]);
  const [team2Players, setTeam2Players] = useState([]);
  const [showTeam1Roster, setShowTeam1Roster] = useState(false);
  const [showTeam2Roster, setShowTeam2Roster] = useState(false);
  const { syncMatch, resetSync } = useMatchSync({
    sport,
    isAuthenticated,
    clerkUser,
    user,
    team1Players,
    team2Players,
    isRefereeing,
  });
  const buildDefaultFormat = () => {
    if (sport === 'kabaddi') return { kabaddiRules: resolveKabaddiRules('standard') };
    if (isCricket) return buildCricketFormat(initialPreset);
    if (initialFormatMode === 'standard') return supportsGoalPeriods(sport) ? periodPreset(sport) : applyStandardDefaults(sport, {});
    if (isGoals) return { mode: 'free' };
    return { type: 'single', target: 15, points: 25 };
  };
  const [format, setFormat] = useState(buildDefaultFormat);
  const [showCustomOvers, setShowCustomOvers] = useState(false);
  const [customOvers, setCustomOvers] = useState('');

  // Cricket scoring state
  const [battingTeam, setBattingTeam] = useState(1);
  const [innings, setInnings] = useState(1);
  const [scores, setScores] = useState({
    team1: { runs: 0, balls: 0, wickets: 0, allOut: false },
    team2: { runs: 0, balls: 0, wickets: 0, allOut: false },
  });

  // Sets (volleyball etc.) scoring state
  const [vScore1, setVScore1] = useState(0);
  const [vScore2, setVScore2] = useState(0);

  // Best-of sets tracking
  const [sets, setSets] = useState([{ score1: 0, score2: 0, completed: false }]);
  const [currentSet, setCurrentSet] = useState(0);

  // Sets undo history
  const [vScoreHistory, setVScoreHistory] = useState([]);

  // Goals scoring state
  const [gScore1, setGScore1] = useState(0);
  const [gScore2, setGScore2] = useState(0);
  const [gScoreHistory, setGScoreHistory] = useState([]);
  const [periodState, setPeriodState] = useState(null);
  const periodTime = useGoalsPeriodClock(periodState);
  const [kabaddiMatch, setKabaddiMatch] = useState(null);
  const kabaddiRef = useRef(null);

  // Cricket undo history
  const [cricketHistory, setCricketHistory] = useState([]);
  const [cricketOptionsOpen, setCricketOptionsOpen] = useState(false);

  const hasRecordedScore = Boolean(kabaddiMatch?.state.activeRaid || kabaddiMatch?.state.raidNumber) || vScore1 !== 0 || vScore2 !== 0 || gScore1 !== 0 || gScore2 !== 0 ||
    sets.some(set => set.score1 > 0 || set.score2 > 0) ||
    Object.values(scores).some(score => score.balls > 0 || score.runs > 0 || score.wickets > 0);
  const { scoringStarted, resetScoringStarted } = useScoringProgress(
    phase !== 'setup' && hasRecordedScore, phase === 'setup', restoredScoringStarted, sport,
  );

  // Cricket: Free hit and trial ball state
  const [freeHit, setFreeHit] = useState(false);
  const [trialBallUsed, setTrialBallUsed] = useState(false);
  const draftHydratedSportRef = useRef(null);
  const restoredDraftRef = useRef(false);
  const scoringSportRef = useRef(null);
  const hydratedDraftKeyRef = useRef(null);
  const [activeDraftKey, setActiveDraftKey] = useState(null);
  const quickMatchDraftKey = activeDraftKey;

  // Live broadcast (dkt/b0z): mirror each point/undo to the public watch page with
  // the engine-derived snapshot. Additive — localStorage stays authoritative; a
  // failed/offline broadcast never breaks local scoring. Consent is global.
  const [liveEnabled, setLiveEnabled] = useState(false);
  const live = useLiveBroadcast({ enabled: liveEnabled });
  const liveRef = useRef(live);
  liveRef.current = live;
  // Records the latest scoring action; its broadcast snapshot is computed from the
  // COMMITTED state in the post-commit effect below (a point can end a set / chase).
  const broadcastIntentRef = useRef(null);
  // Stable per-match id (R2): mint it when scoring STARTS and persist/restore
  // it in the draft. Null until
  // then so the bar doesn't fire goLive on the setup screen.
  const liveMatchIdRef = useRef(null);

  // Result state
  const [result, setResult] = useState(null);
  useWakeLock(phase === 'scoring');

  useEffect(() => {
    if (user?.role === 'referee') {
      setIsRefereeing(true);
    } else if (user?.role && user.role !== 'both') {
      setIsRefereeing(false);
    }
  }, [user?.role]);

  // Start timer when scoring begins
  useEffect(() => {
    if (phase === 'scoring') {
      if (!startedAtRef.current) startedAtRef.current = new Date().toISOString();
      timer.start();
    } else if (phase === 'result') {
      timer.pause();
    }
  }, [phase]);

  useEffect(() => {
    const hydrationKey = startNewMatch ? `${sport}:new` : `${sport}:${resultMatchId || ''}:${resumeMatchId || ''}`;
    if (draftHydratedSportRef.current === hydrationKey) return;
    const previousSport = draftHydratedSportRef.current;
    draftHydratedSportRef.current = hydrationKey;
    restoredDraftRef.current = false;
    scoringSportRef.current = null;
    setRestoredScoringStarted(false);
    if (isKabaddi) migrateLegacyKabaddiBackups();

    if (resultMatchId) {
      const saved = loadQuickMatch(resultMatchId);
      if (!isCompletedMatch(saved) || saved.sport !== sport) {
        navigate('/history', { replace: true });
        return;
      }
      completion.hydrate(saved, `${sport}:quick:${resultMatchId}`);
      restoredDraftRef.current = true;
      setTeam1Name(saved.team1Name || saved.team1 || 'Team A');
      setTeam2Name(saved.team2Name || saved.team2 || 'Team B');
      setTeam1Color(normaliseHex(saved.team1Color) ?? DEFAULT_TEAM_COLOURS.a);
      setTeam2Color(normaliseHex(saved.team2Color) ?? DEFAULT_TEAM_COLOURS.b);
      const savedSource = saved.customSetupSource || (isCricket && lastCustomSetup && matchesSetupPreset(setupRuleValues(sportConfig, saved.format), setupRuleValues(sportConfig, lastCustomSetup.format)) ? lastCustomSetup.source : null);
      if (savedSource) setCustomSetupSource(savedSource);
      if (saved.format) setFormat(saved.format);
      if (isCricket) {
        const preset = CRICKET_FORMATS.find(f => f.id === saved.format?.preset)
          || CRICKET_FORMATS.find(f => f.id === (saved.format?.totalInnings === 4 ? 'test' : 'custom'));
        setCricketPreset(preset.id);
        setFormatMode(preset.customizable ? 'custom' : 'standard');
      }
      setResult(saved);
      setPhase('result');
      return;
    }

    const migrated = migrateQuickMatchDraft(sport);
    // The old bare address still resumes after refresh. Creation links opt into
    // setup explicitly so starting another match never replaces this snapshot.
    const currentDraft = !resumeMatchId && !startNewMatch
      ? loadQuickMatchDrafts([sportConfig]).sort((a, b) => (inProgressTimestamp(b) || 0) - (inProgressTimestamp(a) || 0))[0]
      : null;
    const restoredKey = resumeMatchId ? getQuickMatchDraftKey(sport, resumeMatchId) : startNewMatch ? null : currentDraft?.draftKey || migrated?.key;
    if (isKabaddiMigrationBackup(restoredKey)) {
      navigate('/history', { replace: true });
      return;
    }
    const draft = restoredKey ? (migrated?.key === restoredKey ? migrated.draft : loadData(restoredKey, null)) : null;
    hydratedDraftKeyRef.current = restoredKey;
    setActiveDraftKey(restoredKey || null);
    const saved = draft?.quickMatchId !== undefined && draft?.quickMatchId !== null ? loadQuickMatch(draft.quickMatchId) : null;
    if (completion.hydrate(isCompletedMatch(saved) ? saved : draft, `${sport}:quick:${draft?.quickMatchId || 'setup'}`, () => {
      if (isCompletedMatch(saved)) clearData(restoredKey);
      navigate('/history', { replace: true });
    })) return;
    if (!draft || draft.sport !== sport || draft.phase !== 'scoring') {
      // Also resolves an initial 'restoring' phase (refresh with no draft on
      // this device): the restore address falls back to a fresh setup form.
      if (previousSport || phase !== 'setup') {
        setPhase('setup');
        setResult(null);
        timer.pause();
        setSaveWarning('');
      }
      return;
    }

    restoredDraftRef.current = true;
    setRestoredScoringStarted(draft.scoringStarted === true);
    scoringSportRef.current = sport;
    setTeam1Name(draft.team1Name || '');
    setTeam2Name(draft.team2Name || '');
    // Drafts from before team colours (or with a tampered value) fall back to red v blue.
    setTeam1Color(normaliseHex(draft.team1Color) ?? DEFAULT_TEAM_COLOURS.a);
    setTeam2Color(normaliseHex(draft.team2Color) ?? DEFAULT_TEAM_COLOURS.b);
    setPeriodState(draft.periodState?.version === 1 ? draft.periodState : draft.format?.periods?.version === 1 ? createPeriodMatch(draft.format.periods, Date.now()) : null);
    const restoredSource = draft.customSetupSource || (isCricket && lastCustomSetup && matchesSetupPreset(setupRuleValues(sportConfig, draft.format), setupRuleValues(sportConfig, lastCustomSetup.format)) ? lastCustomSetup.source : null);
    if (restoredSource) setCustomSetupSource(restoredSource);
    if (isCricket && draft.format?.preset) { setCricketPreset(draft.format.preset); setFormatMode(draft.format.preset === 'custom' ? 'custom' : 'standard'); }
    if (draft.format) setFormat(freezeSetsFormat(sportConfig, draft.format, { legacy: true }));
    if (draft.scores) setScores(draft.scores);
    if (Array.isArray(draft.sets)) setSets(draft.sets);
    if (typeof draft.currentSet === 'number') setCurrentSet(draft.currentSet);
    if (typeof draft.vScore1 === 'number') setVScore1(draft.vScore1);
    if (typeof draft.vScore2 === 'number') setVScore2(draft.vScore2);
    if (typeof draft.gScore1 === 'number') setGScore1(draft.gScore1);
    if (typeof draft.gScore2 === 'number') setGScore2(draft.gScore2);
    if (Array.isArray(draft.vScoreHistory)) setVScoreHistory(draft.vScoreHistory);
    if (Array.isArray(draft.gScoreHistory)) setGScoreHistory(draft.gScoreHistory);
    if (Array.isArray(draft.cricketHistory)) setCricketHistory(draft.cricketHistory);
    if (typeof draft.innings === 'number') setInnings(draft.innings);
    if (typeof draft.battingTeam === 'number') setBattingTeam(draft.battingTeam);
    if (typeof draft.freeHit === 'boolean') setFreeHit(draft.freeHit);
    if (typeof draft.trialBallUsed === 'boolean') setTrialBallUsed(draft.trialBallUsed);
    if (Object.hasOwn(draft, 'servingTeam')) setServingTeam(draft.servingTeam);
    if (typeof draft.sidesSwapped === 'boolean') setSidesSwapped(draft.sidesSwapped);
    if (typeof draft.lastAction === 'string') setLastAction(draft.lastAction);
    if (isKabaddi && draft.kabaddi) {
      try {
        const { match, migrated } = restoreKabaddiMatch(draft, {
          format: draft.format, names: [draft.team1Name || 'Team A', draft.team2Name || 'Team B'],
          colours: [normaliseHex(draft.team1Color) ?? DEFAULT_TEAM_COLOURS.a, normaliseHex(draft.team2Color) ?? DEFAULT_TEAM_COLOURS.b],
        });
        const backupKey = kabaddiMigrationBackupKey(restoredKey);
        if (migrated && !loadData(backupKey) && !saveData(backupKey, draft)) throw new Error('Could not retain original saved match');
        kabaddiRef.current = match;
        setKabaddiMatch(match);
        setGScore1(matchTotals(match)[0]); setGScore2(matchTotals(match)[1]);
        setFormat({ ...draft.format, kabaddiRules: match.state.rules });
      } catch {
        setSaveWarning('This saved kabaddi match could not be read. Its original data is retained.');
        setPhase('setup');
        return;
      }
    }
    // Restore the stable live id (R2) so a reload re-attaches to the SAME live match
    // (create is idempotent on owner+clientMatchId). Fall back for pre-feature drafts.
    liveMatchIdRef.current = draft.quickMatchId ?? createQuickMatchId();
    // A sport switch can restore another draft while phase is already 'scoring'.
    timer.restore(getRestoredTimerElapsed(draft), true);
    startedAtRef.current = draft.startedAt || new Date().toISOString();
    if (!location.state?.freshStart) {
      setSaveWarning('Resumed your in-progress quick match on this device.');
    }
    setPhase('scoring');
    if (!resumeMatchId && draft.quickMatchId !== undefined && draft.quickMatchId !== null && restoredKey === getQuickMatchDraftKey(sport, draft.quickMatchId)) {
      draftHydratedSportRef.current = `${sport}::${draft.quickMatchId}`;
      navigate(`/${sport}/quick?resume=${encodeURIComponent(draft.quickMatchId)}`, { replace: true });
    }
  }, [sport, resultMatchId, resumeMatchId, startNewMatch]);

  useEffect(() => {
    // A staged winner is still a draft until its terminal save succeeds.
    if (completion.committed || phase !== 'scoring') return;
    if (scoringSportRef.current !== sport) return;
    if (!quickMatchDraftKey) return;
    if (hydratedDraftKeyRef.current !== quickMatchDraftKey) return;

    const saved = saveData(quickMatchDraftKey, {
      phase,
      sport,
      scoringStarted,
      customSetupSource,
      team1Name,
      team2Name,
      team1Color,
      team2Color,
      format,
      scores,
      sets,
      currentSet,
      vScore1,
      vScore2,
      gScore1,
      gScore2,
      vScoreHistory,
      gScoreHistory,
      periodState,
      cricketHistory,
      innings,
      battingTeam,
      freeHit,
      trialBallUsed,
      servingTeam,
      sidesSwapped,
      lastAction,
      ...(isKabaddi && kabaddiMatch ? { kabaddi: kabaddiMatch } : {}),
      quickMatchId: liveMatchIdRef.current,
      timerElapsed: timer.elapsed,
      startedAt: startedAtRef.current,
      updatedAt: new Date().toISOString(),
    });
    if (!saved) setSaveWarning('Save failed - storage may be full. Export your data.');
    // `timer.elapsed` is intentionally omitted: it ticks every second, which would
    // re-serialize and re-save the entire draft each tick. We persist `startedAt`
    // and reconstruct elapsed from wall-clock on restore, so the per-tick write is
    // pure churn. The body still snapshots the latest timer value on real changes.
  }, [customSetupSource, periodState, kabaddiMatch, battingTeam, cricketHistory, currentSet, format, freeHit, gScore1, gScore2, gScoreHistory, innings, lastAction, phase, quickMatchDraftKey, scores, scoringStarted, servingTeam, sidesSwapped, sets, sport, team1Color, team1Name, team2Color, team2Name, trialBallUsed, vScore1, vScore2, vScoreHistory]);

  // Whether this sport rotates serve to the point winner (drives the snapshot's
  // servingTeam). Declared HERE, before the broadcast effect that reads it, so the
  // effect's dependency array doesn't hit a temporal-dead-zone ReferenceError.
  const tracksPointWinnerServe = format.setsRules?.version === 1 || sport === 'volleyball' || sport === 'badminton';

  // Quick goals boards track the whole match, not individual halves or quarters.
  const goalsPeriodLabel = periodTime ? periodTime.label : format.mode === 'points'
    ? `First to ${format.target}`
    : format.mode === 'timed'
      ? `${format.timeLimit / 60} min match`
      : sportConfig?.name;

  // Live broadcast: build the latest point/undo snapshot from the COMMITTED state
  // (a single tap can end a set / chase / open the next unit, which React applies
  // asynchronously). No-op until the bar has run goLive — point/undo return null
  // until then. The dependency array lists EVERY score-state variable read below.
  let liveSnapshot;
  if (isCricket) {
    const battingName = battingTeam === 1 ? team1Name : team2Name;
    const battingScore = battingTeam === 1 ? scores.team1 : scores.team2;
    const chaseTarget = innings === 2 ? (battingTeam === 1 ? scores.team2 : scores.team1).runs + 1 : null;
    liveSnapshot = {
      pointsA: scores.team1.runs,
      pointsB: scores.team2.runs,
      setsA: 0,
      setsB: 0,
      setScores: [],
      servingTeam: undefined,
      currentUnit: innings,
      periodLabel: `${battingName} ${battingScore.runs}/${battingScore.wickets} (${ballsToOvers(battingScore.balls)})${chaseTarget === null ? '' : ` · Target ${chaseTarget}`}`,
    };
  } else if (isGoals) {
    liveSnapshot = {
      pointsA: gScore1,
      pointsB: gScore2,
      setsA: 0,
      setsB: 0,
      setScores: [],
      currentUnit: 1,
      periodLabel: goalsPeriodLabel,
      ...(periodState ? periodSnapshot(periodState, gScore1, gScore2) : {}),
    };
  } else if (format.type === 'best-of') {
    const completed = sets.filter((s) => s.completed);
    liveSnapshot = {
      pointsA: sets[currentSet]?.score1 || 0,
      pointsB: sets[currentSet]?.score2 || 0,
      setsA: completed.filter((s) => s.score1 > s.score2).length,
      setsB: completed.filter((s) => s.score2 > s.score1).length,
      setScores: completed.map((s) => ({ a: s.score1, b: s.score2 })),
      servingTeam: tracksPointWinnerServe ? broadcastServer(servingTeam) : undefined,
      currentUnit: currentSet + 1,
      periodLabel: `${format.setsRules?.unit || 'Set'} ${currentSet + 1}`,
    };
  } else {
    liveSnapshot = {
      pointsA: vScore1,
      pointsB: vScore2,
      setsA: 0,
      setsB: 0,
      setScores: [],
      servingTeam: tracksPointWinnerServe ? broadcastServer(servingTeam) : undefined,
      currentUnit: 1,
      periodLabel: `${format.setsRules?.unit || sportConfig?.config?.setLabel || 'Set'} 1`,
    };
  }


  if (isKabaddi && kabaddiMatch) liveSnapshot = { ...liveSnapshot, kabaddi: kabaddiSnapshot(kabaddiMatch) };

  useEffect(() => {
    const intent = broadcastIntentRef.current;
    if (!intent) return;
    broadcastIntentRef.current = null;

    const snapshot = liveSnapshot;
    if (intent.kind === 'undo') {
      liveRef.current.undo({ at: intent.at, snapshot });
    } else {
      liveRef.current.point({ team: intent.team, value: intent.kind === 'serve' ? 0 : intent.value ?? 1, ...(intent.kind === 'serve' ? { type: intent.type || 'serve_change' } : intent.kind === 'period' ? { type: 'correction' } : {}), at: intent.at, snapshot });
    }
  }, [periodState, scores, gScore1, gScore2, vScore1, vScore2, sets, currentSet, servingTeam, innings, battingTeam, isCricket, isGoals, format.type, tracksPointWinnerServe, team1Name, team2Name, goalsPeriodLabel]);

  // Finalize ordering (R1): finalizeMatch runs SYNCHRONOUSLY inside the scoring
  // handlers at auto-completion, so the winning point's broadcast effect runs AFTER
  // it. A separate effect declared IMMEDIATELY AFTER the snapshot effect runs in
  // source order — so the last point enqueues BEFORE finalize drains+archives.
  useEffect(() => {
    if (phase === 'result') void liveRef.current.finalize({ resultType: result?.resultType, snapshot: {
      ...liveSnapshot,
      ...(result?.periodState ? periodSnapshot(result.periodState, result.score1, result.score2) : {}),
      ...(result?.kabaddi ? { kabaddi: kabaddiSnapshot(result.kabaddi) } : {}),
    } });
  }, [phase]);

  // Apply cricket defaults when the quick-match sport route changes.
  useEffect(() => {
    if (restoredDraftRef.current) return;
    if (!isCricket || !sport) return;

    const preset = CRICKET_FORMATS.find(f => f.id === preselectedFormat);
    const nextPreset = preset?.id || 'T20';
    setCricketPreset(nextPreset);
    setFormatMode(preset?.customizable ? 'custom' : 'standard');
    setFormat(buildCricketFormat(nextPreset));
    setRulesOpen(false);
  }, [isCricket, preselectedFormat, sport]);

  // Reset defaults when leaving cricket on the same mounted quick-match route.
  useEffect(() => {
    if (restoredDraftRef.current) return;
    if (isCricket || !sport) return;
    if (sport === 'kabaddi') { setFormat({ kabaddiRules: resolveKabaddiRules('standard') }); return; }

    setFormatMode('standard');
    setRulesOpen(false);
    const defaults = getSportDefaults(sport);
    if (defaults && Object.keys(defaults).length > 0) {
      setFormat(supportsGoalPeriods(sport) ? periodPreset(sport) : applyStandardDefaults(sport, {}));
    }
  }, [isCricket, sport]);

  // Apply standard defaults when format mode is 'standard'
  useEffect(() => {
    if (restoredDraftRef.current) return;
    if (isCricket || formatMode !== 'standard' || !sport || sport === 'kabaddi') return;

    const defaults = getSportDefaults(sport);
    if (defaults && Object.keys(defaults).length > 0) {
      setFormat(supportsGoalPeriods(sport) ? periodPreset(sport) : applyStandardDefaults(sport, {}));
    }
  }, [formatMode, isCricket, sport]);

  // Goals mode helpers
  const isTimedMode = isGoals && !(isKabaddi && kabaddiMatch) && format.mode === 'timed';
  const isPointsMode = isGoals && !(isKabaddi && kabaddiMatch) && format.mode === 'points';
  const timeLimit = isTimedMode ? format.timeLimit : null;
  const remainingSeconds = periodTime ? periodTime.remaining : isTimedMode ? Math.max(0, timeLimit - timer.elapsed) : null;
  const isTimeUp = isTimedMode && remainingSeconds === 0;
  const scoringUnit = sportConfig?.config?.scoringUnit || 'point';
  // A no-draw sport tied at full time still needs ONE deciding score, so the
  // time-up lock must permit exactly that — otherwise 0-0 with no undo history is a
  // dead end (can't score, can't undo, can't end on a tie). Once the tie breaks,
  // needsDecidingScore goes false and the lock re-engages.
  const goalsDrawAllowed = sportConfig?.config?.drawAllowed ?? true;
  const needsDecidingScore = isTimeUp && !goalsDrawAllowed && gScore1 === gScore2;
  const scoringLocked = periodState ? periodState.phase !== 'playing' : isTimeUp && !needsDecidingScore;

  // Timed mode: pause when the clock first reaches zero. Open the end prompt ONCE,
  // but only when the match is actually endable — not while a no-draw tie still
  // needs a deciding score (so the prompt appears after that decider breaks the
  // tie). The one-shot ref resets whenever the clock isn't up (e.g. a new match).
  const timeUpPromptedRef = useRef(false);
  useEffect(() => {
    if (periodState) return;
    if (!isTimeUp) {
      timeUpPromptedRef.current = false;
      return;
    }
    timer.pause();
    if (!needsDecidingScore && !timeUpPromptedRef.current) {
      timeUpPromptedRef.current = true;
      setShowEndConfirm(true);
    }
  }, [isTimeUp, needsDecidingScore, timer.isRunning]);

  // Live broadcast descriptor (shared across all three sport branches). clientMatchId
  // stays null until scoring starts (so the bar doesn't fire goLive on setup).
  const liveScorecardKind = isKabaddi && kabaddiMatch ? 'kabaddi' : isCricket ? 'cricket' : isGoals ? 'goals' : 'volleyball';
  const liveDescriptor = {
    snapshot: liveSnapshot,
    clientMatchId: liveMatchIdRef.current !== null ? buildQuickMatchClientId(sport, liveMatchIdRef.current) : null,
    sport,
    scorecardKind: liveScorecardKind,
    teamA: teamColourOn ? { name: team1Name, color: team1Color } : { name: team1Name },
    teamB: teamColourOn ? { name: team2Name, color: team2Color } : { name: team2Name },
    ...(isKabaddi && kabaddiMatch ? {
      players: kabaddiMatch.rosters.flatMap((list, i) => list.map((name, slot) => ({ team: i ? 'B' : 'A', name, slotId: `${i ? 'B' : 'A'}${slot + 1}` })).filter(p => p.name)),
      kabaddiHistory: raidStory(kabaddiMatch),
    } : {}),
  };

  const formatCountdown = (seconds) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };
  const createSyncMeta = (status, error = '') => ({
    status,
    error,
    updatedAt: new Date().toISOString(),
  });

  const normalizeWinnerToken = (winner) => {
    if (typeof winner !== 'string') return winner;
    const lower = winner.trim().toLowerCase();
    if (lower === 'draw') return 'Draw';
    if (lower === 'tie') return 'Tie';
    return winner;
  };

  const summarizeInningsScore = (entry) => {
    if (!Array.isArray(entry.innings) || entry.innings.length === 0) return null;
    const t1Id = entry.team1Id || 'team1';
    const t2Id = entry.team2Id || 'team2';
    const score1 = entry.innings
      .filter((inn) => inn.teamId === t1Id)
      .reduce((sum, inn) => sum + (inn.runs || 0), 0);
    const score2 = entry.innings
      .filter((inn) => inn.teamId === t2Id)
      .reduce((sum, inn) => sum + (inn.runs || 0), 0);
    return { score1, score2 };
  };

  const persistQuickMatch = (entry) => {
    const nowIso = new Date().toISOString();
    const inningsSummary = summarizeInningsScore(entry);
    const canonicalTeam1 = entry.team1 || entry.team1Name || team1Name.trim();
    const canonicalTeam2 = entry.team2 || entry.team2Name || team2Name.trim();
    const score1 = typeof entry.score1 === 'number'
      ? entry.score1
      : (inningsSummary?.score1 ?? entry.team1Score?.runs ?? 0);
    const score2 = typeof entry.score2 === 'number'
      ? entry.score2
      : (inningsSummary?.score2 ?? entry.team2Score?.runs ?? 0);
    const canonicalDate = entry.date || entry.completedAt || entry.createdAt || nowIso;
    const normalized = {
      ...entry,
      ...(customSetupSource ? { customSetupSource } : {}),
      team1: canonicalTeam1,
      team2: canonicalTeam2,
      team1Name: entry.team1Name || canonicalTeam1,
      team2Name: entry.team2Name || canonicalTeam2,
      score1,
      score2,
      date: canonicalDate,
      winner: normalizeWinnerToken(entry.winner),
    };
    if ((normalized.status === 'completed' || normalized.winner) && !normalized.completedAt) {
      normalized.completedAt = canonicalDate;
    }
    const ok = saveQuickMatch(normalized);
    if (!ok) {
      setSaveWarning('Save failed - storage may be full. Export your data.');
      return false;
    }
    setSaveWarning('');
    return true;
  };

  const syncCompletedMatch = (entry) => {
    if (!isAuthenticated) {
      resetSync();
      return;
    }
    void syncMatch(entry);
  };

  const finalizeMatch = (entry, decided = true) => completion.complete(() => {
    entry = recordMatchOutcome(entry, decided);
    void endMatchImpact();

    const matchId = liveMatchIdRef.current ?? entry.id;
    const clientMatchId = entry.clientMatchId || buildQuickMatchClientId(sport, matchId);
    const frozenPeriod = entry.periodState ? freezePeriodMatch(entry.periodState, Date.now(), decided) : null;
    const nextResult = {
      ...entry,
      ...(frozenPeriod ? { periodState: frozenPeriod, elapsedSeconds: periodPlayedSeconds(frozenPeriod, Date.now()) } : {}),
      id: matchId,
      status: 'completed',
      clientMatchId,
      sync: createSyncMeta(isAuthenticated && user ? 'syncing' : 'idle'),
      // The picked team colours stay with the local record so Home can show the last match in
      // them. Local only: normalizeMatchForConvex does not send them.
      ...(teamColourOn ? { team1Color, team2Color } : {}),
    };

    if (!persistQuickMatch(nextResult)) return false;
    setShowEndConfirm(false);
    setResult(nextResult);
    if (frozenPeriod) setPeriodState(frozenPeriod);
    clearData(quickMatchDraftKey);
    setPhase('result');
    syncCompletedMatch(nextResult);
    return true;
  });

  const getTeamLabel = (team) => (team === 1 ? team1Name : team2Name);

  const restoreEndMatchTriggerFocus = () => {
    const trigger = endMatchTriggerRef.current;
    endMatchTriggerRef.current = null;
    if (!trigger || typeof trigger.focus !== 'function') return;

    if (typeof globalThis.requestAnimationFrame === 'function') {
      globalThis.requestAnimationFrame(() => trigger.focus());
    } else {
      trigger.focus();
    }
  };

  const requestEndMatch = (event) => {
    endMatchTriggerRef.current = event?.currentTarget || null;
    setShowEndConfirm(true);
  };

  const cancelEndMatch = () => {
    setShowEndConfirm(false);
    restoreEndMatchTriggerFocus();
  };

  const confirmEndMatch = () => {
    setShowEndConfirm(false);
    endMatchTriggerRef.current = null;
    endMatchManually();
  };

  // Discard the in-progress quick match. Gated behind a confirm dialog so a single
  // tap can't silently wipe an in-progress match (the actual wipe is in confirm*).
  const requestDiscardQuickMatch = () => {
    setShowDiscardConfirm(true);
  };
  const cancelDiscardQuickMatch = () => {
    setShowDiscardConfirm(false);
  };
  const confirmDiscardQuickMatch = () => {
    setShowDiscardConfirm(false);
    // Tear down any in-flight live broadcast so a discarded match doesn't leave an
    // orphaned live session streaming to spectators.
    liveRef.current?.reset?.();
    if (!clearData(quickMatchDraftKey)) {
      setSaveWarning('Could not delete this match. Please try again.');
      return;
    }
    scoringSportRef.current = null;
    setActiveDraftKey(null);
    navigate('/app');
  };

  const handleSideSwap = () => {
    void correctionImpact();
    setSidesSwapped(prev => !prev);
    setLastAction('Sides swapped');
  };

  const totalBalls = isCricket
    ? (format.trackOvers !== false
      ? (format.overs ? format.overs * 6 : Infinity)
      : (format.maxBalls || Infinity))
    : Infinity;
  const maxWickets = isCricket ? quickCricketMaxWickets(format) : 10;

  const startMatch = () => {
    if (!team1Name.trim() || !team2Name.trim()) return;
    if (isCustomSetup(format, customSetupSource, sportConfig)) saveCustomSetup(sport, { format, source: customSetupSource });
    const presetId = format.kabaddiRules?.presetId;
    saveSetupPrefs(sport, {
      colours: teamColourOn ? [team1Color, team2Color] : null,
      formatId: sport === 'kabaddi' ? (['quick', 'standard', 'women', 'pro'].includes(presetId) ? presetId : null)
        : supportsGoalPeriods(sport) ? (['official', 'casual'].includes(format.periodPreset) ? format.periodPreset : null)
        : isCricket ? cricketPreset : selectedFormatChoice(sportConfig, format, cricketPreset),
    });
    setSaveWarning('');
    setVScore1(0);
    setVScore2(0);
    setGScore1(0);
    setGScore2(0);
    setSets([{ score1: 0, score2: 0, completed: false }]);
    setCurrentSet(0);
    setVScoreHistory([]);
    setGScoreHistory([]);
    setPeriodState(null);
    setCricketHistory([]);
    setScores({ team1: { runs: 0, balls: 0, wickets: 0, allOut: false }, team2: { runs: 0, balls: 0, wickets: 0, allOut: false } });
    setInnings(1);
    setBattingTeam(1);
    const frozenFormat = supportsSetsRules(sport) ? freezeSetsFormat(sportConfig, { ...format, setsRules: undefined }) : supportsGoalPeriods(sport) && format.mode === 'timed' && !format.periods ? periodPreset(sport, 'custom', sport === 'football' ? 2 : 4, format.timeLimit / 60 / (sport === 'football' ? 2 : 4)) : format;
    setFormat(frozenFormat);
    const initialPeriodState = frozenFormat.periods?.version === 1 ? createPeriodMatch(frozenFormat.periods, Date.now()) : null;
    setPeriodState(initialPeriodState);
    const initialServingTeam = frozenFormat.setsRules?.initialServer ?? (supportsSetsRules(sport) ? null : 1);
    setServingTeam(initialServingTeam);
    setLastAction('');
    setSidesSwapped(false);
    setShowEndConfirm(false);
    setShowDiscardConfirm(false);
    setShowInningsBreak(false);
    timer.reset();
    startedAtRef.current = null;
    scoringSportRef.current = sport;

    // Test format (4 innings) → save to quick match storage and navigate to test scorer
    if (isCricket && format.totalInnings === 4) {
      const matchId = createQuickMatchId();
      const nowIso = new Date().toISOString();
      const match = {
        id: matchId, sport,
        team1Id: 'team1', team2Id: 'team2',
        team1: team1Name.trim(), team2: team2Name.trim(),
        team1Name: team1Name.trim(), team2Name: team2Name.trim(),
        team1Color, team2Color,
        format,
        status: 'in-progress',
        innings: [],
        score1: 0,
        score2: 0,
        date: nowIso,
        createdAt: nowIso,
      };
      if (!persistQuickMatch(match)) return;
      setResult(null);
      resetSync();
      navigate(`/${sport}/quick/test-match/${matchId}`);
      return true;
    }

    if (isTennis) {
      const matchId = createQuickMatchId();
      const nowIso = new Date().toISOString();
      const draft = buildTennisQuickDraft({
        matchId,
        sport,
        team1Name: team1Name.trim(),
        team2Name: team2Name.trim(),
        format,
        sets: null,
        nowIso,
      });
      draft.team1Color = team1Color;
      draft.team2Color = team2Color;
      if (!saveData(getTennisQuickDraftKey(matchId), draft)) {
        setSaveWarning('Save failed - storage may be full. Export your data.');
        return;
      }
      setResult(null);
      resetSync();
      navigate(`/${sport}/quick/live/${matchId}`);
      return true;
    }

    // Mint the stable live-broadcast match id (R2) right before scoring begins —
    // tennis/test-cricket branches above navigate away and never reach this line.
    setResult(null);
    resetSync();
    liveMatchIdRef.current = createQuickMatchId();
    setActiveDraftKey(getQuickMatchDraftKey(sport, liveMatchIdRef.current));
    hydratedDraftKeyRef.current = getQuickMatchDraftKey(sport, liveMatchIdRef.current);
    draftHydratedSportRef.current = `${sport}::${liveMatchIdRef.current}`;
    if (isKabaddi) {
      const match = createKabaddiMatch({ format, names: [team1Name.trim(), team2Name.trim()], colours: [team1Color, team2Color], rosters: [team1Players, team2Players] });
      const key = getQuickMatchDraftKey(sport, liveMatchIdRef.current);
      const initial = { phase: 'scoring', sport, team1Name, team2Name, team1Color, team2Color, format, quickMatchId: liveMatchIdRef.current, startedAt: new Date().toISOString() };
      if (!persistKabaddiDraft({ key, previous: initial, match, save: saveData, nowIso: new Date().toISOString() })) {
        setSaveWarning('Save failed. Free device storage before starting.'); return;
      }
      kabaddiRef.current = match; setKabaddiMatch(match);
    } else {
      // Persist the opening draft synchronously: navigating to the canonical
      // /quick/live/<id> URL remounts this scorer (tennis shares the route),
      // so the restore pass on the new mount must find the draft already saved.
      const nowIso = new Date().toISOString();
      const initialDraft = {
        phase: 'scoring', sport, scoringStarted: false, customSetupSource,
        team1Name, team2Name, team1Color, team2Color, format: frozenFormat,
        scores: { team1: { runs: 0, balls: 0, wickets: 0, allOut: false }, team2: { runs: 0, balls: 0, wickets: 0, allOut: false } },
        sets: [{ score1: 0, score2: 0, completed: false }], currentSet: 0,
        vScore1: 0, vScore2: 0, gScore1: 0, gScore2: 0, vScoreHistory: [], gScoreHistory: [],
        periodState: initialPeriodState, cricketHistory: [], innings: 1, battingTeam: 1,
        freeHit: false, trialBallUsed: false, servingTeam: initialServingTeam, sidesSwapped: false,
        lastAction: '', quickMatchId: liveMatchIdRef.current, timerElapsed: 0, startedAt: nowIso, updatedAt: nowIso,
      };
      if (!saveData(getQuickMatchDraftKey(sport, liveMatchIdRef.current), initialDraft)) {
        setSaveWarning('Save failed. Free device storage before starting.'); return;
      }
    }
    navigate(`/${sport}/quick/live/${liveMatchIdRef.current}`, { replace: true, state: { freshStart: true } });
    setPhase('scoring');
  };

  cricketScoresRef.current = scores;
  const getCricketTransition = candidate => getQuickCricketTransition(candidate, { format, innings, battingTeam });

  const commitCricketScores = (update) => {
    if (completion.locked) return;
    // Same-turn actions must share the latest score before React renders it.
    const next = update(cricketScoresRef.current);
    cricketScoresRef.current = next;
    if (getCricketTransition(next) === 'complete') completion.lock();
    setScores(next);
  };

  // Cricket: Add runs
  const addRuns = (runs) => {
    if (completion.locked) return;
    const now = Date.now();
    if (now - lastClickRef.current < 150) return;
    lastClickRef.current = now;
    void scoreImpact();

    if (freeHit) setFreeHit(false);

    const key = battingTeam === 1 ? 'team1' : 'team2';
    const battingName = battingTeam === 1 ? team1Name : team2Name;
    setLastAction(`${battingName} +${runs} run${runs === 1 ? '' : 's'}`);
    broadcastIntentRef.current = { kind: 'point', team: battingTeam === 1 ? 'A' : 'B', value: runs, at: Date.now() };
    setCricketHistory(prev => [...prev, { type: 'runs', key, value: runs, freeHit, innings, battingTeam }]);

    commitCricketScores(prev => ({
      ...prev,
      [key]: { ...prev[key], runs: prev[key].runs + runs, balls: prev[key].balls + 1 },
    }));
  };

  const addWicket = () => {
    if (completion.locked) return;
    const now = Date.now();
    if (now - lastClickRef.current < 150) return;
    lastClickRef.current = now;
    void scoreImpact();

    if (freeHit) setFreeHit(false);

    const key = battingTeam === 1 ? 'team1' : 'team2';
    const battingName = battingTeam === 1 ? team1Name : team2Name;
    setLastAction(`${battingName} wicket`);
    // A wicket adds no runs; broadcast it as a value-0 point so the public snapshot
    // (which carries the authoritative score + wicket count) refreshes.
    broadcastIntentRef.current = { kind: 'point', team: battingTeam === 1 ? 'A' : 'B', value: 0, at: Date.now() };
    setCricketHistory(prev => [...prev, { type: 'wicket', key, freeHit, innings, battingTeam }]);

    commitCricketScores(prev => {
      const team = { ...prev[key], wickets: prev[key].wickets + 1, balls: prev[key].balls + 1 };
      if (team.wickets >= maxWickets) team.allOut = true;
      return { ...prev, [key]: team };
    });
  };

  const addExtra = (type) => {
    if (completion.locked) return;
    const now = Date.now();
    if (now - lastClickRef.current < 150) return;
    lastClickRef.current = now;
    void scoreImpact();

    const key = battingTeam === 1 ? 'team1' : 'team2';
    const battingName = battingTeam === 1 ? team1Name : team2Name;
    const countsAsBall = type === 'bye' || type === 'legBye';
    // Byes / leg byes are legal deliveries, so a free hit is used up even when no
    // runs come off the bat. Wides / no-balls don't count as a ball and keep it.
    if (countsAsBall && freeHit) setFreeHit(false);
    const extraLabel = { wide: 'wide', noBall: 'no ball', bye: 'bye', legBye: 'leg bye' };
    setLastAction(`${battingName} ${extraLabel[type] || 'extra'} +1`);
    broadcastIntentRef.current = { kind: 'point', team: battingTeam === 1 ? 'A' : 'B', value: 1, at: Date.now() };
    setCricketHistory(prev => [...prev, { type: 'extra', key, extraType: type, freeHit, innings, battingTeam }]);
    commitCricketScores(prev => ({
      ...prev,
      [key]: { ...prev[key], runs: prev[key].runs + 1, balls: prev[key].balls + (countsAsBall ? 1 : 0) },
    }));

    // No ball triggers free hit if format supports it
    if (type === 'noBall' && format.freeHit) {
      setFreeHit(true);
    }
  };

  const undoCricketAction = () => {
    if (completion.locked) return;
    if (cricketHistory.length === 0) return;
    void correctionImpact();

    broadcastIntentRef.current = { kind: 'undo', at: Date.now() };
    const last = cricketHistory[cricketHistory.length - 1];
    setCricketHistory(prev => prev.slice(0, -1));
    setLastAction('Undid last cricket action');
    if (typeof last.innings === 'number') setInnings(last.innings);
    if (typeof last.battingTeam === 'number') setBattingTeam(last.battingTeam);

    // Restore free hit state from history entry
    setFreeHit(last.freeHit || false);

    commitCricketScores(prev => {
      const team = { ...prev[last.key] };
      if (last.type === 'runs') {
        team.runs = Math.max(0, team.runs - last.value);
        team.balls = Math.max(0, team.balls - 1);
      } else if (last.type === 'wicket') {
        team.wickets = Math.max(0, team.wickets - 1);
        team.balls = Math.max(0, team.balls - 1);
        team.allOut = false;
      } else if (last.type === 'extra') {
        team.runs = Math.max(0, team.runs - 1);
        if (last.extraType === 'bye' || last.extraType === 'legBye') {
          team.balls = Math.max(0, team.balls - 1);
        }
        team.allOut = false;
      }
      return { ...prev, [last.key]: team };
    });
  };

  const makeTimerFields = () => ({
    startedAt: startedAtRef.current,
    endedAt: new Date().toISOString(),
    elapsedSeconds: periodState ? periodPlayedSeconds(periodState, Date.now()) : timer.elapsed,
    ...(periodState ? { periodState } : {}),
  });

  const finishCricketMatch = (finalScores) => {
    const s = finalScores || scores;
    const winner = s.team1.runs > s.team2.runs ? team1Name
      : s.team2.runs > s.team1.runs ? team2Name
      : 'Tie';
    const r = {
      id: Date.now(), sport,
      team1: team1Name, team2: team2Name,
      team1Score: s.team1, team2Score: s.team2,
      winner, format,
      date: new Date().toISOString(),
      ...makeTimerFields(),
    };
    finalizeMatch(r, isLimitedOversMatchDecided({ team1Score: s.team1, team2Score: s.team2, format, innings, battingSecond: battingTeam }));
  };

  // Cricket innings flip / match finish as a single POST-COMMIT effect, instead of
  // side effects inside the setScores updaters (which read stale closure state and
  // could double-fire when React re-invokes an updater under StrictMode/batching).
  // It reads the COMMITTED scores. Ordering vs the broadcast/finalize effects is
  // safe: the boundary ball's broadcast is gated on a one-shot intent ref, so the
  // innings/battingTeam change here re-runs that effect harmlessly (no new intent →
  // no re-broadcast); and finishCricketMatch defers setPhase('result') to the next
  // render, so the winning ball still enqueues before finalize drains (R1).
  useEffect(() => {
    if (!isCricket || phase !== 'scoring') return;
    const transition = getCricketTransition(scores);
    if (transition === 'break') {
      setShowInningsBreak(true);
      setInnings(2);
      setBattingTeam(battingTeam === 1 ? 2 : 1);
    } else if (transition === 'complete') {
      finishCricketMatch(scores);
    }
  }, [scores, innings, battingTeam, isCricket, phase, totalBalls, maxWickets]);

  const completeSetIfNeeded = (candidateSets, setIndex, activeSetIndex = currentSet) => {
    const update = { nextSets: candidateSets, nextActiveSetIndex: null, result: null };
    if (!(format.type === 'best-of' && sportConfig?.config)) return update;
    if (!candidateSets[setIndex]) return update;

    const s1 = candidateSets[setIndex].score1;
    const s2 = candidateSets[setIndex].score2;
    const completionRule = getSetWinRule({ format, sportConfig, currentSet: setIndex });

    if (!isSetComplete({ score1: s1, score2: s2 }, completionRule)) {
      candidateSets[setIndex].completed = false;
      return update;
    }

    candidateSets[setIndex].completed = true;
    const resultScore = getBestOfResultScore(candidateSets);
    const t1SetsWon = resultScore.setsWon1;
    const t2SetsWon = resultScore.setsWon2;
    const setsToWin = format.setsRules?.setsToWin ?? Math.ceil(format.sets / 2);

    if (t1SetsWon >= setsToWin || t2SetsWon >= setsToWin) {
      const winner = t1SetsWon > t2SetsWon ? team1Name : team2Name;
      const r = {
        id: Date.now(), sport,
        team1: team1Name, team2: team2Name,
        sets: candidateSets,
        score1: resultScore.score1,
        score2: resultScore.score2,
        setsWon1: t1SetsWon,
        setsWon2: t2SetsWon,
        winner, format,
        date: new Date().toISOString(),
        ...makeTimerFields(),
      };
      return { ...update, result: r };
    }

    if (setIndex === activeSetIndex && !candidateSets[setIndex + 1]) {
      candidateSets.push({ score1: 0, score2: 0, completed: false });
      return { ...update, nextActiveSetIndex: setIndex + 1 };
    }

    return update;
  };

  const applySetCompletionUpdate = (update) => {
    setSets(update.nextSets);
    if (typeof update.nextActiveSetIndex === 'number') {
      setCurrentSet(update.nextActiveSetIndex);
      if (format.setsRules?.version === 1) setServingTeam(firstServerForSet(format.setsRules, update.nextActiveSetIndex, update.nextSets));
      if (format.setsRules?.endChangeBetweenSets) setSidesSwapped(prev => !prev);
    }
    if (update.result) finalizeMatch(update.result);
  };

  const updateSetsServe = (score, winner, candidateSets = sets, index = currentSet) => {
    const rules = format.setsRules;
    if (!rules) return;
    setServingTeam(serveAfterPoint(rules, { score, currentSet: index, sets: candidateSets, servingTeam, winner }));
    const before = format.type === 'best-of' ? sets[index] : { score1: vScore1, score2: vScore2 };
    if (before && endChangeDue(rules, index, score) !== endChangeDue(rules, index, before)) setSidesSwapped(prev => !prev);
  };

  const chooseSetServer = (team) => {
    if (completion.locked) return;
    if (team == null && servingTeam == null) return;
    setVScoreHistory(prev => [...prev, { sets: cloneSetsSnapshot(sets), currentSet, vScore1, vScore2, servingTeam, sidesSwapped }].slice(-100));
    const next = cloneSetsSnapshot(sets);
    const rules = format.setsRules;
    const score = format.type === 'best-of' ? next[currentSet] : { score1: vScore1, score2: vScore2 };
    if (rules.serviceMode === 'alternating' || (!score.score1 && !score.score2)) next[currentSet] = { ...next[currentSet], firstServer: team };
    setSets(next);
    setServingTeam(rules.serviceMode === 'alternating' ? serveAfterPoint(rules, { score, sets: next, currentSet, servingTeam: team }) : team);
    setLastAction(team ? 'Server recorded' : 'Server unknown');
    broadcastIntentRef.current = { kind: 'serve', type: team == null ? 'correction' : 'serve_change', team: broadcastServer(team ?? servingTeam), at: Date.now() };
  };

  // Volleyball: Add point
  const addPoint = (team) => {
    if (completion.locked) return;
    if (format.setsRules?.scoringMode === 'side-out' && servingTeam == null) {
      setSaveWarning('Choose the serving team before scoring a side-out rally.');
      return;
    }
    // Debounce rapid clicks
    const now = Date.now();
    if (now - lastClickRef.current < 150) return;
    lastClickRef.current = now;
    void scoreImpact();

    if (!format.setsRules && tracksPointWinnerServe) setServingTeam(team);
    setLastAction(`${getTeamLabel(team)} +1 ${scoringUnit}`);

    broadcastIntentRef.current = { kind: 'point', team: team === 1 ? 'A' : 'B', at: Date.now() };

    setVScoreHistory(prev => [...prev, {
      team,
      vScore1,
      vScore2,
      sets: cloneSetsSnapshot(sets),
      currentSet,
      servingTeam,
      sidesSwapped,
    }].slice(-100));

    if (format.setsRules?.scoringMode === 'side-out' && servingTeam !== team) {
      setServingTeam(team);
      broadcastIntentRef.current = { kind: 'serve', team: broadcastServer(team), at: Date.now() };
      return;
    }

    // Best-of format (multi-set)
    if (format.type === 'best-of' && sportConfig?.config) {
      const newSets = applySetPoint(sets, currentSet, team);
      updateSetsServe(newSets[currentSet], team, newSets);
      applySetCompletionUpdate(completeSetIfNeeded(newSets, currentSet));
    } else {
      // Single set format
      const target = format.target;
      const updater = (prev) => prev + 1;
      if (team === 1) {
        setVScore1(updater);
      } else {
        setVScore2(updater);
      }

      const newS1 = team === 1 ? vScore1 + 1 : vScore1;
      const newS2 = team === 2 ? vScore2 + 1 : vScore2;
      updateSetsServe({ score1: newS1, score2: newS2 }, team);

      const complete = format.setsRules
        ? isSetComplete({ score1: newS1, score2: newS2 }, getSetWinRule({ format, sportConfig }))
        : validateSingleSetScore(newS1, newS2, target, sportConfig?.config?.winBy ?? 2, sportConfig?.config?.maxPoints ?? null);
      if (complete) {
        const winner = newS1 > newS2 ? team1Name : team2Name;
        const r = {
          id: Date.now(), sport,
          team1: team1Name, team2: team2Name,
          score1: newS1, score2: newS2,
          winner, format,
          date: new Date().toISOString(),
          ...makeTimerFields(),
        };
            finalizeMatch(r);
      }
    }
  };

  const undoPoint = () => {
    if (completion.locked) return;
    if (vScoreHistory.length === 0) return;
    void correctionImpact();

    broadcastIntentRef.current = { kind: 'undo', at: Date.now() };
    const last = vScoreHistory[vScoreHistory.length - 1];
    setVScoreHistory(prev => prev.slice(0, -1));
    setLastAction('Undid last point');

    if (Array.isArray(last.sets)) {
      setSets(last.sets);
      setCurrentSet(last.currentSet || 0);
    }
    if (Object.hasOwn(last, 'servingTeam')) setServingTeam(last.servingTeam);
    if (typeof last.sidesSwapped === 'boolean') setSidesSwapped(last.sidesSwapped);

    if (typeof last.vScore1 === 'number' && typeof last.vScore2 === 'number') {
      setVScore1(last.vScore1);
      setVScore2(last.vScore2);
      return;
    }

    if (last.team === 1) setVScore1(prev => Math.max(0, prev - 1));
    else setVScore2(prev => Math.max(0, prev - 1));
  };

  const adjustSetScore = (team, delta) => {
    if (completion.locked) return;
    const teamName = getTeamLabel(team);
    const activeSetScore = sets[currentSet] || { score1: 0, score2: 0, completed: false };
    const correctsPreviousSet = format.type === 'best-of'
      && delta < 0
      && currentSet > 0
      && activeSetScore.score1 === 0
      && activeSetScore.score2 === 0
      && sets[currentSet - 1]?.completed;
    const correctionSet = correctsPreviousSet ? sets[currentSet - 1] : activeSetScore;
    const activeScore = format.type === 'best-of'
      ? (team === 1 ? correctionSet?.score1 || 0 : correctionSet?.score2 || 0)
      : (team === 1 ? vScore1 : vScore2);
    if (delta < 0 && activeScore === 0) {
      setLastAction(`${teamName} already at 0`);
      return;
    }

    void correctionImpact();
    setLastAction(`${teamName} ${delta > 0 ? '+1' : '-1'} correction`);
    broadcastIntentRef.current = delta > 0
      ? { kind: 'point', team: team === 1 ? 'A' : 'B', at: Date.now() }
      : { kind: 'undo', at: Date.now() };
    setVScoreHistory(prev => [...prev, {
      team,
      vScore1,
      vScore2,
      sets: cloneSetsSnapshot(sets),
      currentSet,
      servingTeam,
      sidesSwapped,
    }].slice(-100));
    if (!format.setsRules && delta > 0 && tracksPointWinnerServe) setServingTeam(team);

    if (format.type === 'best-of') {
      const nextSets = cloneSetsSnapshot(sets);
      const currentScores = nextSets[currentSet] || { score1: 0, score2: 0, completed: false };
      const shouldCorrectPreviousSet = delta < 0
        && currentSet > 0
        && currentScores.score1 === 0
        && currentScores.score2 === 0
        && nextSets[currentSet - 1]?.completed;
      const targetSet = shouldCorrectPreviousSet ? currentSet - 1 : currentSet;

      if (!nextSets[targetSet]) nextSets[targetSet] = { score1: 0, score2: 0, completed: false };
      const key = team === 1 ? 'score1' : 'score2';
      nextSets[targetSet] = {
        ...nextSets[targetSet],
        [key]: Math.max(0, (nextSets[targetSet][key] || 0) + delta),
        completed: false,
      };

      if (shouldCorrectPreviousSet) nextSets.splice(targetSet + 1);
      if (format.setsRules?.version === 1) {
        updateSetsServe(nextSets[targetSet], delta > 0 ? team : null, nextSets, targetSet);
        if (shouldCorrectPreviousSet && format.setsRules.endChangeBetweenSets) setSidesSwapped(prev => !prev);
      }

      const update = completeSetIfNeeded(nextSets, targetSet, targetSet);
      applySetCompletionUpdate(update);
      if (update.nextActiveSetIndex === null && shouldCorrectPreviousSet) setCurrentSet(targetSet);
      return;
    }

    const newS1 = team === 1 ? Math.max(0, vScore1 + delta) : vScore1;
    const newS2 = team === 2 ? Math.max(0, vScore2 + delta) : vScore2;
    setVScore1(newS1);
    setVScore2(newS2);
    if (format.setsRules?.version === 1) updateSetsServe({ score1: newS1, score2: newS2 }, delta > 0 ? team : null);

    const singleComplete = format.setsRules
      ? isSetComplete({ score1: newS1, score2: newS2 }, getSetWinRule({ format, sportConfig }))
      : validateSingleSetScore(newS1, newS2, format.target, sportConfig?.config?.winBy ?? 2, sportConfig?.config?.maxPoints ?? null);
    if (delta > 0 && singleComplete) {
      const winner = newS1 > newS2 ? team1Name : team2Name;
      const r = {
        id: Date.now(), sport,
        team1: team1Name, team2: team2Name,
        score1: newS1, score2: newS2,
        winner, format,
        date: new Date().toISOString(),
        ...makeTimerFields(),
      };
      finalizeMatch(r);
    }
  };

  const getGoalWinner = (score1, score2) => {
    const drawAllowed = sportConfig?.config?.drawAllowed ?? true;
    if (score1 > score2) return team1Name;
    if (score2 > score1) return team2Name;
    return drawAllowed ? 'Draw' : 'Tie';
  };

  const finalizeGoalScore = (score1, score2) => {
    const drawAllowed = sportConfig?.config?.drawAllowed ?? true;
    if (!drawAllowed && score1 === score2) {
      void warningImpact();
      setSaveWarning(`${sportConfig.name} cannot end tied. Add the deciding score before ending.`);
      return;
    }

    finalizeMatch({
      id: Date.now(), sport,
      team1: team1Name, team2: team2Name,
      score1, score2,
      winner: getGoalWinner(score1, score2),
      format,
      date: new Date().toISOString(),
      ...makeTimerFields(),
    });
  };

  // Goals: Add score for a team
  const addGoal = (team, value = 1, actionLabel) => {
    if (completion.locked) return;
    // Timed mode: once the clock hits zero scoring is locked — EXCEPT the one
    // deciding score a no-draw tie still needs (scoringLocked encodes that). This
    // is the load-bearing guard; the render also disables the controls to match.
    if (scoringLocked) return;
    const now = Date.now();
    if (now - lastClickRef.current < 150) return;
    lastClickRef.current = now;
    void scoreImpact();

    const newS1 = team === 1 ? gScore1 + value : gScore1;
    const newS2 = team === 2 ? gScore2 + value : gScore2;

    broadcastIntentRef.current = { kind: 'point', team: team === 1 ? 'A' : 'B', value, at: Date.now() };

    if (periodState) setPeriodState(applyPeriodAction(periodState, { type: 'score', team: team === 1 ? 'A' : 'B', value, at: now }));
    if (team === 1) setGScore1(newS1);
    else setGScore2(newS2);
    setGScoreHistory(prev => [...prev, { team, value }]);
    setLastAction(sport === 'basketball' && teamColourOn
      ? `${getTeamLabel(team)} +${value}`
      : teamColourOn && actionLabel
      ? `${getTeamLabel(team)} · ${actionLabel}`
      : `${getTeamLabel(team)} +${value} ${scoringUnit}${value === 1 ? '' : 's'}`);

    // Auto-end in points mode
    if (isPointsMode && format.target) {
      if (newS1 >= format.target || newS2 >= format.target) {
        finalizeGoalScore(newS1, newS2);
      }
    }
  };

  const undoGoal = () => {
    if (completion.locked) return;
    if (periodState) {
      const previous = undoPeriodAction(periodState, Date.now());
      const totals = periodTotals(previous);
      broadcastIntentRef.current = { kind: 'period', team: 'A', value: 0, at: Date.now() };
      setPeriodState(previous); setGScore1(totals.A); setGScore2(totals.B); setLastAction('Undid last action');
      return;
    }
    if (gScoreHistory.length === 0) return;
    void correctionImpact();

    broadcastIntentRef.current = { kind: 'undo', at: Date.now() };
    const last = gScoreHistory[gScoreHistory.length - 1];
    if (last.team === 1) setGScore1(prev => Math.max(0, prev - last.value));
    else setGScore2(prev => Math.max(0, prev - last.value));
    setGScoreHistory(prev => prev.slice(0, -1));
    setLastAction('Undid last score');
  };

  const adjustGoalScore = (team, delta) => {
    if (completion.locked) return;
    const teamName = getTeamLabel(team);
    const currentScore = team === 1 ? gScore1 : gScore2;
    if (delta < 0 && currentScore === 0) {
      setLastAction(`${teamName} already at 0`);
      return;
    }

    if (periodState) {
      const next = applyPeriodAction(periodState, { type: 'score', team: team === 1 ? 'A' : 'B', value: delta, at: Date.now() });
      const totals = periodTotals(next); setPeriodState(next); setGScore1(totals.A); setGScore2(totals.B);
      broadcastIntentRef.current = { kind: 'period', team: 'A', value: 0, at: Date.now() };
      setLastAction(`${teamName} correction`); return;
    }
    void correctionImpact();
    broadcastIntentRef.current = delta > 0
      ? { kind: 'point', team: team === 1 ? 'A' : 'B', value: delta, at: Date.now() }
      : { kind: 'undo', at: Date.now() };
    const newS1 = team === 1 ? Math.max(0, gScore1 + delta) : gScore1;
    const newS2 = team === 2 ? Math.max(0, gScore2 + delta) : gScore2;
    setGScore1(newS1);
    setGScore2(newS2);
    setGScoreHistory(prev => [...prev, { team, value: delta }]);
    setLastAction(`${teamName} ${delta > 0 ? '+1' : '-1'} correction`);

    if (delta > 0 && isPointsMode && format.target && (newS1 >= format.target || newS2 >= format.target)) {
      finalizeGoalScore(newS1, newS2);
    }
  };

  const isCurrentMatchDecided = () => isKabaddi && kabaddiRef.current
    ? resolveKabaddiFinishState(kabaddiRef.current.state, Date.now()).phase === 'finishReview'
    : isCricket
    ? isLimitedOversMatchDecided({ team1Score: scores.team1, team2Score: scores.team2, format, innings, battingSecond: battingTeam })
    : isGoals
      ? periodState ? periodResultDecided(periodState, gScore1, gScore2, sportConfig?.config?.drawAllowed ?? true) : isGoalsMatchDecided({ format, score1: gScore1, score2: gScore2, elapsedSeconds: timer.elapsed, drawAllowed: sportConfig?.config?.drawAllowed ?? true })
      : isSetsMatchDecided({ sets, format, sportConfig, score1: vScore1, score2: vScore2 });
  const commitKabaddi = next => {
    if (completion.locked || !quickMatchDraftKey) return false;
    const previous = loadData(quickMatchDraftKey);
    if (!previous || !persistKabaddiDraft({ key: quickMatchDraftKey, previous, match: next, save: saveData, nowIso: new Date().toISOString() })) {
      setSaveWarning('Save failed. The last tap was not accepted. Free storage and try again.');
      return false;
    }
    const before = kabaddiRef.current;
    kabaddiRef.current = next;
    setKabaddiMatch(next);
    const totalsAfter = matchTotals(next);
    const snapshot = { pointsA: totalsAfter[0], pointsB: totalsAfter[1], setsA: 0, setsB: 0, setScores: [], currentUnit: next.state.half, kabaddi: kabaddiSnapshot(next) };
    for (const update of kabaddiUpdates(before, next)) {
      void liveRef.current.point({ team: next.state.nextRaidTeam ? 'B' : 'A', value: 0, at: Date.now(), snapshot, type: update.type, kabaddi: update.data });
    }
    const totals = matchTotals(next);
    setGScore1(totals[0]); setGScore2(totals[1]);
    return true;
  };

  const finalizeKabaddi = () => {
    const current = kabaddiRef.current;
    if (!current || completion.locked) return;
    const state = resolveKabaddiFinishState(current.state, Date.now());
    const natural = state.phase === 'finishReview';
    const finalMatch = { ...current, ...(natural ? { state: finishKabaddi(state) } : {}), resultType: natural ? 'decided' : 'abandoned' };
    const [score1, score2] = matchTotals(finalMatch);
    const saved = finalizeMatch({ id: Date.now(), sport, team1: team1Name, team2: team2Name, score1, score2,
      winner: natural ? (score1 === score2 ? 'Draw' : score1 > score2 ? team1Name : team2Name) : null,
      resultType: natural ? 'decided' : 'abandoned', kabaddi: finalMatch,
      format, date: new Date().toISOString(), ...makeTimerFields() }, natural);
    if (saved) {
      const finalTotals = matchTotals(finalMatch);
      void liveRef.current.point({ team: 'A', value: 0, at: Date.now(), type: 'kabaddi_state', kabaddi: { kind: 'state' }, snapshot: { pointsA: finalTotals[0], pointsB: finalTotals[1], setsA: 0, setsB: 0, setScores: [], currentUnit: finalMatch.state.half, kabaddi: kabaddiSnapshot(finalMatch) } });
    }
  };

  const applyGoalPeriod = (type) => {
    if (completion.locked) return;
    broadcastIntentRef.current = { kind: 'period', team: 'A', value: 0, at: Date.now() };
    setPeriodState(applyPeriodAction(periodState, { type, at: Date.now() }));
    setLastAction('');
  };

  const endMatchGoals = () => {
    if (isCurrentMatchDecided()) return finalizeGoalScore(gScore1, gScore2);
    return finalizeMatch({ id: Date.now(), sport, team1: team1Name, team2: team2Name,
      score1: gScore1, score2: gScore2, format, date: new Date().toISOString(), ...makeTimerFields() }, false);
  };

  const getManualSetsResult = () => {
    if (format.type === 'best-of') {
      const bestOfResult = getBestOfResultScore(sets, { includeActiveWhenTied: true });
      return {
        score1: bestOfResult.score1,
        score2: bestOfResult.score2,
        winner: getWinnerName(bestOfResult.score1, bestOfResult.score2, team1Name, team2Name),
        extra: { sets, setsWon1: bestOfResult.setsWon1, setsWon2: bestOfResult.setsWon2 },
      };
    }

    return {
      score1: vScore1,
      score2: vScore2,
      winner: getWinnerName(vScore1, vScore2, team1Name, team2Name),
      extra: {},
    };
  };

  const endMatchManually = () => {
    if (completion.locked) return;
    if (isCricket) {
      finishCricketMatch(scores);
    } else if (isKabaddi && kabaddiRef.current) {
      finalizeKabaddi();
    } else if (isGoals) {
      endMatchGoals();
    } else {
      const manualResult = getManualSetsResult();
      const r = {
        id: Date.now(), sport,
        team1: team1Name, team2: team2Name,
        score1: manualResult.score1, score2: manualResult.score2,
        ...manualResult.extra,
        winner: manualResult.winner, format, date: new Date().toISOString(),
        ...makeTimerFields(),
      };
      finalizeMatch(r, isCurrentMatchDecided());
    }
  };

  const resetMatchState = (nextPhase = 'setup') => {
    setLiveEnabled(false);
    live.reset();
    resetScoringStarted();
    setRestoredScoringStarted(false);
    completion.reset();
    if (resultMatchId) {
      // Leave the saved-result address before creating any fresh scoring draft.
      draftHydratedSportRef.current = `${sport}:new`;
      navigate(`/${sport}/quick`, { replace: true, state: { newMatch: true } });
    }
    restoredDraftRef.current = false;
    setSaveWarning('');
    setPhase(nextPhase);
    setScores({ team1: { runs: 0, balls: 0, wickets: 0, allOut: false }, team2: { runs: 0, balls: 0, wickets: 0, allOut: false } });
    setVScore1(0);
    setVScore2(0);
    setGScore1(0);
    setGScore2(0);
    let nextFormat = format;
    let nextServingTeam = 1;
    if (supportsSetsRules(sport)) {
      const fresh = freezeSetsFormat(sportConfig, { ...format, initialServer: null, setsRules: undefined });
      nextFormat = nextPhase === 'scoring' ? fresh : { ...fresh, setsRules: undefined };
      nextServingTeam = fresh.setsRules.initialServer;
      setFormat(nextFormat);
      setServingTeam(nextServingTeam);
    } else setServingTeam(1);
    setLastAction('');
    setShowEndConfirm(false);
    setSidesSwapped(false);
    setGScoreHistory([]);
    setPeriodState(null);
    kabaddiRef.current = null; setKabaddiMatch(null);
    setVScoreHistory([]);
    setSets([{ score1: 0, score2: 0, completed: false }]);
    setCurrentSet(0);
    setCricketHistory([]);
    setFreeHit(false);
    setTrialBallUsed(false);
    setInnings(1);
    setBattingTeam(1);
    setResult(null);
    resetSync();
    liveRef.current?.reset?.(); // drop the prior live session so the next match starts clean (R2)
    timer.reset();
    startedAtRef.current = null;
    // Mint a fresh live id when going STRAIGHT into scoring (e.g. "play again"),
    // matching the setup→start path — otherwise a rematch has no clientMatchId and
    // can't go live. null for setup; the start handler mints there.
    liveMatchIdRef.current = nextPhase === 'scoring' ? createQuickMatchId() : null;
    setActiveDraftKey(nextPhase === 'scoring' ? getQuickMatchDraftKey(sport, liveMatchIdRef.current) : null);
    hydratedDraftKeyRef.current = nextPhase === 'scoring' ? getQuickMatchDraftKey(sport, liveMatchIdRef.current) : null;
    if (nextPhase === 'scoring') {
      const draftKey = getQuickMatchDraftKey(sport, liveMatchIdRef.current);
      const nowIso = new Date().toISOString();
      if (isKabaddi) {
        const match = createKabaddiMatch({ format, names: [team1Name, team2Name], colours: [team1Color, team2Color], rosters: [team1Players, team2Players] });
        const initial = { phase: 'scoring', sport, team1Name, team2Name, team1Color, team2Color, format, quickMatchId: liveMatchIdRef.current, startedAt: nowIso };
        persistKabaddiDraft({ key: draftKey, previous: initial, match, save: saveData, nowIso });
        kabaddiRef.current = match; setKabaddiMatch(match);
      } else {
        const initialDraft = {
          phase: 'scoring', sport, scoringStarted: false, customSetupSource,
          team1Name, team2Name, team1Color, team2Color, format: nextFormat,
          scores: { team1: { runs: 0, balls: 0, wickets: 0, allOut: false }, team2: { runs: 0, balls: 0, wickets: 0, allOut: false } },
          sets: [{ score1: 0, score2: 0, completed: false }], currentSet: 0,
          vScore1: 0, vScore2: 0, gScore1: 0, gScore2: 0, vScoreHistory: [], gScoreHistory: [],
          periodState: null, cricketHistory: [], innings: 1, battingTeam: 1,
          freeHit: false, trialBallUsed: false, servingTeam: nextServingTeam, sidesSwapped: false,
          lastAction: '', quickMatchId: liveMatchIdRef.current, timerElapsed: 0, startedAt: nowIso, updatedAt: nowIso,
        };
        saveData(draftKey, initialDraft);
      }
      scoringSportRef.current = sport;
      draftHydratedSportRef.current = `${sport}::${liveMatchIdRef.current}`;
      // Stay on the current route family (live/:id when already on the live route,
      // else legacy ?resume= on /quick) so Rematch neither switches routes mid-reset
      // nor breaks the app shell's protected-scoring back-guard unwinding.
      const rematchUrl = routeMatchId
        ? `/${sport}/quick/live/${liveMatchIdRef.current}`
        : `/${sport}/quick?resume=${liveMatchIdRef.current}`;
      navigate(rematchUrl, { replace: true, state: { freshStart: true } });
    }
  };

  // === SETUP PHASE ===
  // Game chooses the format, Teams records teams and toss, and Rules edits the current values.
  const cricketHasRules = isCricket && (cricketPreset === 'gully' || cricketPreset === 'custom');
  const hasRulesEditor = cricketHasRules;
  const selectedCricketFormat = isCricket
    ? CRICKET_FORMATS.find(f => f.id === cricketPreset)
    : null;
  const rulesLine = setupRulesLine(sportConfig, format);
  const { kind: formatKind, choices: formatOptions } = formatChoices(sportConfig);
  const selectedFormat = selectedFormatChoice(sportConfig, format, cricketPreset);
  const goalsRow = goalsDetail(sportConfig, format);
  const teamNamesReady = Boolean(team1Name.trim() && team2Name.trim());
  const showRosterSetup = showTeam1Roster || showTeam2Roster;
  const playerCount = team1Players.length + team2Players.length;
  const startButtonLabel = getSetupStartLabel(sportConfig);
  const sportName = sportConfig?.name || 'Quick match';
  const sportVars = sportIdentityVars(sport);
  const sportTint = sportIdentity(sport)?.tint;
  const toggleRosterSetup = () => {
    const nextState = !showRosterSetup;
    setShowTeam1Roster(nextState);
    setShowTeam2Roster(nextState);
  };
  const quickMatchScoringHeading = `${sportConfig?.name || sport || 'Sport'} quick match`;
  const chooseCricketFormat = (presetId) => {
    const preset = CRICKET_FORMATS.find(f => f.id === presetId);
    if (!preset) return;
    setCustomSetupSource(null);
    setCricketPreset(preset.id);
    setFormatMode(preset.customizable ? 'custom' : 'standard');
    setFormat(buildCricketFormat(preset.id));
    setShowCustomOvers(false);
    setCustomOvers('');
  };
  const chooseFormat = (choiceId) => {
    if (formatKind === 'cricket') {
      chooseCricketFormat(choiceId);
      return;
    }
    const next = applyFormatChoice(sportConfig, choiceId, format);
    if (supportsSetsRules(sport)) {
      const source = setupSourcePreset(sportConfig, format, customSetupSource);
      const customised = isCustomSetup(next, source, sportConfig);
      setCustomSetupSource(customised ? source : null);
      setFormat(customised ? applySetsPreset(sport, 'custom', next) : next);
    } else setFormat(next);
  };
  // New matches always start with standard rules; saved custom rules are opt-in on Rules.
  useEffect(() => { setSetupStep(0); if (!restoredDraftRef.current && !resultMatchId) setCustomSetupSource(null); }, [sport]);
  const resetRemembered = () => {
    setCustomSetupSource(null);
    clearSetupPrefs(sport);
    setRemembered(null);
    setTeam1Color(DEFAULT_TEAM_COLOURS.a);
    setTeam2Color(DEFAULT_TEAM_COLOURS.b);
    if (isCricket) { setCricketPreset(initialPreset); setFormatMode(initialFormatMode); }
    setFormat(buildDefaultFormat());
  };
  const goToStep = (index) => {
    setSetupStep(index);
    document.querySelector('[data-screen="setup"]')?.scrollIntoView?.({ block: 'start' });
  };
  const handleSetupBack = () => {
    if (rulesOpen) {
      setRulesOpen(false);
      return;
    }
    if (phase === 'setup' && setupStep > 0) {
      goToStep(setupStep - 1);
      return;
    }
    const browserHistoryIndex = globalThis.history?.state?.idx;
    const hasPriorRoute = typeof browserHistoryIndex === 'number'
      ? browserHistoryIndex > 0
      : location.key !== 'default';
    if (hasPriorRoute) {
      navigate(-1);
      return;
    }
    navigate(`/play?sport=${sport}`, { replace: true });
  };

  const setupHeader = (title, subtitle, backLabel, aside = null) => (
    <div className="kit-setup-top">
      <button type="button" className="se-ctl kit-setup-back" onClick={handleSetupBack} aria-label={backLabel}>
        <BackArrow size={20} />
      </button>
      <span className="kit-setup-badge" aria-hidden="true" />
      <div className="kit-setup-title">
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {aside}
    </div>
  );

  if (phase === 'restoring') {
    return <AppLoading message="Loading match" />;
  }

  if (phase === 'setup' && rulesOpen && hasRulesEditor) {
    const players = format.players || 6;
    const maxPlayers = format.solo ? 10 : 11;
    const oversValue = showCustomOvers ? 'custom' : (format.overs === null ? 'none' : `ov-${format.overs}`);
    const chooseOvers = (id) => {
      if (id === 'custom') {
        setShowCustomOvers(true);
        setCustomOvers('');
        return;
      }
      setFormat(prev => ({ ...prev, overs: id === 'none' ? null : Number(id.slice(3)) }));
      setCustomOvers('');
      setShowCustomOvers(false);
    };
    const houseRules = [
      { key: 'lastManStands', label: 'Last man bats' },
      { key: 'trialBall', label: 'Trial ball' },
      { key: 'oneTipOneHand', label: 'One tip one hand' },
    ];
    return (
      <div className="kit-screen kit-setup" data-screen="setup-rules" style={sportVars}>
        <KitWash from={sportTint} to={sportTint} />
        {setupHeader('Match rules', isCricket ? selectedCricketFormat?.name : sportName, 'Return to match setup')}

        {isCricket && (
          <>
            {cricketPreset === 'custom' && (
              <div className="kit-rules-group">
                <p id="rules-scoring-label" className="kit-setup-label">Scoring format</p>
                <KitSegmented
                  labelledBy="rules-scoring-label"
                  options={[{ id: 'overs', label: 'By overs' }, { id: 'balls', label: 'By balls' }]}
                  value={format.trackOvers === false ? 'balls' : 'overs'}
                  onChange={(id) => setFormat(prev => (id === 'balls'
                    ? { ...prev, trackOvers: false, overs: null, powerplay: [] }
                    : { ...prev, trackOvers: true, maxBalls: null }))}
                />
              </div>
            )}

            {format.trackOvers !== false && (
              <div className="kit-rules-group">
                <p id="rules-overs-label" className="kit-setup-label">Overs</p>
                <KitSegmented
                  labelledBy="rules-overs-label"
                  options={[
                    { id: 'none', label: 'No limit' },
                    ...OVERS_PRESETS.map(p => ({ id: `ov-${p.value}`, label: String(p.value) })),
                    { id: 'custom', label: 'Custom' },
                  ]}
                  value={oversValue}
                  onChange={chooseOvers}
                />
                {showCustomOvers && (
                  <div className="kit-rules-custom">
                    <input
                      type="number"
                      min="1"
                      max="50"
                      inputMode="numeric"
                      className="kit-setup-input"
                      aria-label="Custom overs (1 to 50)"
                      placeholder="1-50"
                      value={customOvers}
                      onChange={(e) => {
                        const v = Number.parseInt(e.target.value, 10);
                        setCustomOvers(e.target.value);
                        if (v >= 1 && v <= 50) setFormat(prev => ({ ...prev, overs: v }));
                      }}
                    />
                    <span className="kit-setup-hint">overs a side</span>
                  </div>
                )}
              </div>
            )}

            {cricketPreset === 'custom' && format.trackOvers === false && (
              <div className="kit-rules-group">
                <p id="rules-balls-label" className="kit-setup-label">Ball limit</p>
                <div className="kit-rules-custom">
                  <KitStepper
                    label="balls"
                    labelledBy="rules-balls-label"
                    value={format.maxBalls || '∞'}
                    onDecrease={() => setFormat(prev => ({ ...prev, maxBalls: Math.max(6, (prev.maxBalls || 30) - 6) }))}
                    onIncrease={() => setFormat(prev => ({ ...prev, maxBalls: (prev.maxBalls || 24) + 6 }))}
                  />
                  <button
                    type="button"
                    className="se-ctl"
                    aria-pressed={!format.maxBalls ? 'true' : 'false'}
                    onClick={() => setFormat(prev => ({ ...prev, maxBalls: null }))}
                  >
                    No limit
                  </button>
                </div>
                <p className="kit-setup-hint">No overs: just runs and balls</p>
              </div>
            )}

            <div className="kit-rules-group">
              <p id="rules-players-label" className="kit-setup-label">Players per side</p>
              <KitStepper
                label="players"
                labelledBy="rules-players-label"
                value={players}
                canDecrease={players > 2}
                canIncrease={players < maxPlayers}
                onDecrease={() => setFormat(prev => ({ ...prev, players: Math.max(2, (prev.players || 6) - 1) }))}
                onIncrease={() => setFormat(prev => ({ ...prev, players: Math.min(prev.solo ? 10 : 11, (prev.players || 6) + 1) }))}
              />
              <p className="kit-setup-hint">{players - 1} wickets to bowl a team out</p>
            </div>

            <div className="kit-rules-group">
              <p id="rules-type-label" className="kit-setup-label">Match type</p>
              <KitSegmented
                labelledBy="rules-type-label"
                options={[{ id: 'solo', label: 'Bat only' }, { id: 'both', label: 'Bat and bowl' }]}
                value={format.solo ? 'solo' : (format.solo === false ? 'both' : null)}
                onChange={(id) => setFormat(prev => (id === 'solo'
                  ? { ...prev, solo: true, players: Math.min(prev.players || 6, 10) }
                  : { ...prev, solo: false }))}
              />
              <p className="kit-setup-hint">{format.solo ? 'One team bats, the other bowls' : 'Both teams bat and bowl'}</p>
            </div>

            <div className="kit-rules-group">
              <p id="rules-innings-label" className="kit-setup-label">Innings</p>
              <KitSegmented
                labelledBy="rules-innings-label"
                options={[{ id: '1', label: '1 per side' }, { id: '2', label: '2 per side (Test)' }]}
                value={(format.totalInnings || 2) === 4 ? '2' : '1'}
                onChange={(id) => setFormat(prev => (id === '2'
                  ? { ...prev, totalInnings: 4, declaration: true, followOn: true }
                  : { ...prev, totalInnings: 2, declaration: false, followOn: false }))}
              />
            </div>

            {cricketPreset === 'gully' && (
              <div className="kit-rules-group">
                <p id="rules-house-label" className="kit-setup-label">House rules</p>
                <div className="kit-seg" role="group" aria-labelledby="rules-house-label" style={{ '--kit-seg-cols': 3 }}>
                  {houseRules.map(rule => (
                    <button
                      key={rule.key}
                      type="button"
                      aria-pressed={format[rule.key] ? 'true' : 'false'}
                      onClick={() => setFormat(prev => ({ ...prev, [rule.key]: !prev[rule.key] }))}
                    >
                      {rule.label}
                    </button>
                  ))}
                </div>
                <p className="kit-setup-hint">
                  {[
                    format.lastManStands && 'Last batter plays alone',
                    format.trialBall && 'First ball doesn’t count',
                    format.oneTipOneHand && 'One-bounce catch is out',
                  ].filter(Boolean).join(' · ') || 'Tap a rule to turn it on'}
                </p>
              </div>
            )}
          </>
        )}

        <p className="kit-setup-rules">{rulesLine}</p>
        <button type="button" className="se-ctl kit-rules-done" onClick={() => setRulesOpen(false)}>
          Done
        </button>
      </div>
    );
  }

  if (phase === 'setup') {
    const teamFields = [
      {
        n: 1, letter: 'A', ref: team1Ref, name: team1Name, setName: setTeam1Name,
        show: showTeam1Suggestions, setShow: setShowTeam1Suggestions, loading: team1Loading,
        empty: team1Empty, results: sortedTeam1, query: debouncedTeam1, colour: team1Color, setColour: setTeam1Color,
      },
      {
        n: 2, letter: 'B', ref: team2Ref, name: team2Name, setName: setTeam2Name,
        show: showTeam2Suggestions, setShow: setShowTeam2Suggestions, loading: team2Loading,
        empty: team2Empty, results: sortedTeam2, query: debouncedTeam2, colour: team2Color, setColour: setTeam2Color,
      },
    ];
    // Steps: what you are playing, the teams, and the rules. Any step opens at any time and Start
    // works from every step, so the untouched steps keep their defaults. Each sport family brings
    // its own Rules step (the shared layout lives in kit/RulesParts); a family without one yet has
    // no Rules step. One line per family, so a family's change touches only its line.
    const rulesStepNode = (() => {
      if (isKabaddi) return <KabaddiRulesStep format={format} onChange={setFormat} />;

      if (supportsGoalPeriods(sport)) return <GoalsRulesStep source={customSetupSource} onSourceChange={setCustomSetupSource} sport={sport} sportConfig={sportConfig} format={format} onChange={setFormat} />; // goals sports (basketball, football, hockey)

      if (isTennis) return <TennisRulesStep format={format} onChange={setFormat} />;
      if (supportsSetsRules(sport)) return <SetsRulesStep source={customSetupSource} onSourceChange={setCustomSetupSource} sport={sport} sportConfig={sportConfig} format={format} onChange={setFormat} names={[team1Name, team2Name]} />; // Set sports use their existing editable rules; tennis keeps its fixed scoring rules.

      if (isCricket) return <CricketRulesStep sportConfig={sportConfig} format={format} cricketPreset={cricketPreset} source={customSetupSource} onSourceChange={setCustomSetupSource}
        onChange={next => { setFormat(next); setCricketPreset(next.preset); setFormatMode(next.preset === 'custom' ? 'custom' : 'standard'); }} />; // cricket

      return null;
    })();
    const setupSteps = [{ id: 'game', label: 'Game' }, { id: 'teams', label: 'Teams' }, ...(rulesStepNode ? [{ id: 'rules', label: 'Rules' }] : [])];
    const stepIndex = Math.min(setupStep, setupSteps.length - 1);
    const stepId = setupSteps[stepIndex].id;
    const formatCards = describeFormatChoices(sportConfig, format);
    // The cards already say the rules (a sets sport's card ends with them), so a separate Rules row
    // would only repeat the chosen card; keep just the Edit rules action there.
    const rulesRepeatPreset = Boolean(rulesLine) && Boolean(formatCards.find(c => c.id === selectedFormat)?.hint?.includes(rulesLine));
    return (
      <div className="kit-screen kit-setup" data-screen="setup" style={sportVars}>
        <KitWash from={sportTint} to={sportTint} />
        {setupHeader(sportName, 'Quick match', stepIndex > 0 ? `Back to ${setupSteps[stepIndex - 1].label}` : 'Go back', (
          <button
            type="button"
            className="kit-setup-link"
            onClick={() => navigate(`/${sport}/tournament`)}
            aria-label="Switch to tournament setup"
          >
            Tournament
          </button>
        ))}
        {saveWarning && (
          <div className="mono-alert mono-alert-danger mb-4" role="alert">
            {saveWarning}
          </div>
        )}
        <SetupStepper steps={setupSteps} current={stepIndex} onSelect={goToStep} />

        {stepId === 'game' && (
          <>
            {remembered && (
              <div className="kit-remembered" role="status">
                <span>Using your last colours for {sportName}.</span>
                <button type="button" className="se-ctl" onClick={resetRemembered}>Reset</button>
              </div>
            )}
            {isKabaddi ? <KabaddiGameStep format={format} onChange={setFormat} /> : supportsGoalPeriods(sport) ? <GoalsGameStep onSourceChange={setCustomSetupSource} sport={sport} format={format} onChange={setFormat} /> : (
              <section className="kit-setup-field" aria-labelledby="setup-format-label">
                <h2 id="setup-format-label" className="kit-setup-label">What are you playing?</h2>
                {formatCards.length > 0 && (
                  <KitChoiceGrid labelledBy="setup-format-label" columns={1} options={formatCards} value={selectedFormat} onChange={chooseFormat} />
                )}
                {goalsRow && (
                  <div className="kit-rules-group" style={{ marginTop: 12 }}>
                    <p id="setup-detail-label" className="kit-setup-label">{goalsRow.label}</p>
                    <KitSegmented
                      labelledBy="setup-detail-label"
                      options={goalsRow.options}
                      value={goalsRow.selected}
                      onChange={(id) => setFormat(prev => applyGoalsDetail(prev, id))}
                    />
                  </div>
                )}
                {rulesStepNode ? null : rulesRepeatPreset
                  ? hasRulesEditor && <button type="button" className="kit-linkbtn" onClick={() => setRulesOpen(true)}>Edit rules</button>
                  : <RulesRow label="Rules" summary={rulesLine} actionLabel="Edit rules" onClick={hasRulesEditor ? () => setRulesOpen(true) : undefined} />}
              </section>
            )}
          </>
        )}

        {stepId === 'teams' && (
          <>
            <TeamCards
              coloured={teamColourOn}
              colourStyle={teamColourStyle}
              teams={teamFields.map(t => ({
                n: t.n, letter: t.letter, name: t.name, colour: t.colour, rowRef: t.ref,
                onName: e => { t.setName(e.target.value); t.setShow(e.target.value.length >= 2); },
                onFocus: () => t.setShow(true),
                onColour: t.setColour,
                suggestions: t.show && (t.loading || t.empty || t.results.length > 0) && (
                  <div className="kit-setup-suggest">
                    {t.loading && <p role="status">Searching teams…</p>}
                    {t.empty && <p role="status">No saved teams match “{t.query}”.</p>}
                    {t.results.map(r => (
                      <button
                        key={r._id}
                        type="button"
                        onClick={() => { t.setName(r.name); t.setShow(false); }}
                        onMouseDown={e => e.preventDefault()}
                      >
                        <span>{r.name}</span>
                        <small>{r.matchCount} match{r.matchCount !== 1 ? 'es' : ''}</small>
                      </button>
                    ))}
                  </div>
                ),
              }))}
            />
            {isKabaddi && <KabaddiFirstRaid format={format} onChange={setFormat} names={[team1Name, team2Name]} />}
            <div className="kit-setup-field">
              <RulesRow
                label="Players"
                summary={playerCount > 0 ? `${playerCount} added` : 'Optional: name who plays'}
                actionLabel={showRosterSetup ? 'Hide players' : `Add players${playerCount > 0 ? ` (${playerCount})` : ''}`}
                expanded={showRosterSetup}
                onClick={toggleRosterSetup}
              />
              {showRosterSetup && (
                <div className="kit-setup-roster">
                  {teamFields.map(t => (
                    <div key={t.n}>
                      <h3>Team {t.letter} players</h3>
                      <PlayerSearchInput
                        players={t.n === 1 ? team1Players : team2Players}
                        onAdd={p => (t.n === 1 ? setTeam1Players : setTeam2Players)(prev => [...prev, p])}
                        onRemove={i => (t.n === 1 ? setTeam1Players : setTeam2Players)(prev => prev.filter((_, idx) => idx !== i))}
                        placeholder="Search @username or type name"
                      />
                    </div>
                  ))}
                </div>
              )}
              {showRefereeOption && (
                <label className="kit-setup-check">
                  <input
                    type="checkbox"
                    checked={isRefereeing}
                    onChange={e => setIsRefereeing(e.target.checked)}
                  />
                  <span>I&apos;m refereeing this match</span>
                </label>
              )}
            </div>
          </>
        )}

        {stepId === 'rules' && <>
          <LastCustomSetup saved={lastCustomSetup}
            summary={lastCustomSetup ? (lastCustomSetup.format.kabaddiRules ? kabaddiRulesLine(lastCustomSetup.format.kabaddiRules) : setupRulesLine(sportConfig, lastCustomSetup.format)) : ''}
            onUse={saved => {
              try {
                const rules = withoutSetupToss(saved.format);
                setFormat(isKabaddi ? { ...format, kabaddiRules: resolveKabaddiRules('custom', rules.kabaddiRules) }
                  : { ...rules, ...(Object.hasOwn(format, 'initialServer') ? { initialServer: format.initialServer } : {}) });
              } catch { return; }
              setCustomSetupSource(saved.source);
              if (isCricket) { setCricketPreset('custom'); setFormatMode('custom'); }
            }} />
          {rulesStepNode}
        </>}

        <div className="kit-setup-cta">
          <button
            type="button"
            onClick={startMatch}
            className="se-go"
            aria-disabled={!teamNamesReady}
            aria-describedby={!teamNamesReady ? 'start-match-hint' : undefined}
          >
            {startButtonLabel}
            <GoArrow />
          </button>
          {!teamNamesReady && (
            <p id="start-match-hint" role="status" className="kit-setup-hint">
              Add both team names to start the match.
            </p>
          )}
        </div>
      </div>
    );
  }

  // === SCORING PHASE ===
  const timerDisplay = periodTime ? periodTime.formatted : isTimedMode
    ? formatCountdown(remainingSeconds)
    : timer.formatted;
  const timerColor = isTimeUp ? 'var(--destructive)' : 'var(--se-color-ink-muted)';

  const quickButtons = sportConfig?.config?.quickButtons;
  const hasQuickButtons = quickButtons && quickButtons.length > 0;

  // Cricket scoring helpers
  const showOvers = !isCricket || format.trackOvers !== false;
  const formatPreset = isCricket && format?.preset ? getCricketFormat(format.preset) : null;
  const presetLabel = formatPreset?.name || '';
  // `skin` lets a board restyle the dialogs (and show the score they act on) without forking them.
  const renderEndMatchDialog = (skin = {}) => (showEndConfirm ? (
    <ConfirmDialog {...skin} message={isCurrentMatchDecided() ? undefined : EARLY_FINISH_MESSAGE} onCancel={cancelEndMatch} onConfirm={confirmEndMatch} />
  ) : null);
  const endMatchDialog = renderEndMatchDialog();

  const renderDiscardDialog = (skin = {}) => (showDiscardConfirm ? (
    <ConfirmDialog
      {...skin}
      idPrefix="discard-match"
      tone="danger"
      title="Discard match?"
      message={`Delete ${team1Name} v ${team2Name}, ${isCricket ? `${scores.team1.runs}/${scores.team1.wickets}–${scores.team2.runs}/${scores.team2.wickets}` : isGoals ? `${gScore1}–${gScore2}` : format.type === 'best-of' ? `${sets[currentSet]?.score1 || 0}–${sets[currentSet]?.score2 || 0}` : `${vScore1}–${vScore2}`}? This can't be undone.`}
      confirmLabel="Discard"
      cancelLabel="Keep scoring"
      onCancel={cancelDiscardQuickMatch}
      onConfirm={confirmDiscardQuickMatch}
    />
  ) : null);
  const discardDialog = renderDiscardDialog();

  if (phase === 'scoring') {
    if (isCricket) {
      const currentKey = battingTeam === 1 ? 'team1' : 'team2';
      const currentScore = scores[currentKey];
      const currentName = battingTeam === 1 ? team1Name : team2Name;
      const otherScore = battingTeam === 1 ? scores.team2 : scores.team1;
      const otherName = battingTeam === 1 ? team2Name : team1Name;
      const target = innings === 2
        ? (battingTeam === 2 ? scores.team1.runs : scores.team2.runs)
        : null;

      // Innings break: summarise innings 1 and the chase target before innings 2
      // scoring. Not persisted to the draft, so a reload simply resumes scoring.
      if (showInningsBreak) {
        return (
          <div className="mono-scorer-screen mono-arena-screen">
            <div className="mono-scorer-shell mono-cricket-shell">
              <h1 className="sr-only">{quickMatchScoringHeading}</h1>
              <section
                className="mono-card"
                role="dialog"
                aria-modal="true"
                aria-label="Innings break"
                style={{ margin: 'auto', maxWidth: 420, padding: 24, display: 'flex', flexDirection: 'column', gap: 16, textAlign: 'center' }}
              >
                <p className="font-swiss" style={{ fontSize: '0.75rem', letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--se-color-ink-muted)' }}>
                  Innings break
                </p>
                <div>
                  <p className="text-sm" style={{ color: 'var(--se-color-ink-muted)' }}>{otherName} scored</p>
                  <p className="mono-score" style={{ fontSize: '2rem', fontWeight: 800 }}>{otherScore.runs}/{otherScore.wickets}</p>
                  <p className="text-xs" style={{ color: 'var(--se-color-ink-faint)' }}>({ballsToOvers(otherScore.balls)} overs)</p>
                </div>
                <p className="text-sm" style={{ color: 'var(--se-color-ink)' }}>
                  {currentName} need <strong>{(target ?? 0) + 1}</strong> to win
                  {showOvers && format.overs ? ` from ${format.overs} overs` : ''}.
                </p>
                <button type="button" className="mono-btn-primary w-full" style={{ minHeight: 52 }} onClick={() => setShowInningsBreak(false)}>
                  Start innings 2
                </button>
              </section>
            </div>
          </div>
        );
      }

      // CrickHeroes-style derived context (no new storage)
      const overSummary = cricketOverSummary(cricketHistory, innings, battingTeam);
      const overPips = overSummary.pips;
      const crr = currentScore.balls > 0 ? calculateRunRate(currentScore.runs, currentScore.balls) : 0;

      // Powerplay
      const currentOver = Math.floor(currentScore.balls / 6) + 1;
      const powerplay = showOvers ? getPowerplayPhase(format, currentOver) : null;

      // Gully indicators
      const isLastMan = format.lastManStands && currentScore.wickets >= maxWickets - 1 && currentScore.wickets < maxWickets;
      const showTrialBall = format.trialBall && !trialBallUsed && innings === 1 && currentScore.balls === 0;

      // Overs/balls display
      const oversDisplay = showOvers
        ? `${ballsToOvers(currentScore.balls)} ov${format.overs ? ' / ' + format.overs : ''}`
        : `${currentScore.balls} balls${format.maxBalls ? ' / ' + format.maxBalls : ''}`;
      const otherOversDisplay = showOvers
        ? `${ballsToOvers(otherScore.balls)} ov`
        : `${otherScore.balls} balls`;

      // Kit Craft hero + facts card (matches MonoCricketGuidedScorer): runs in the
      // displayed over for the caption, and the chase numbers when innings 2 sets
      // a target. Scoring writes runs/balls/wickets only — these stay derived.
      const overRuns = overSummary.runs;
      const overEmptySlots = Math.max(0, 6 - overSummary.legalInOver);
      const runsNeeded = target !== null ? Math.max(0, target + 1 - currentScore.runs) : null;
      const ballsLeft = target !== null && totalBalls !== Infinity
        ? Math.max(0, totalBalls - currentScore.balls)
        : null;
      const lastEntry = overSummary.lastEntry;
      const lastBallLabel = !lastEntry
        ? null
        : lastEntry.type === 'wicket'
          ? 'W'
          : lastEntry.type === 'extra'
            ? ({ wide: 'Wd', noBall: 'Nb', bye: 'B', legBye: 'Lb' }[lastEntry.extraType] || 'Ex')
            : String(lastEntry.value);

      return (
        <div className="mono-scorer-screen cricket-board" data-cricket-board="" style={teamColourStyle} data-batting={battingTeam === 2 ? 'b' : 'a'}>
          <div className="mono-scorer-shell sb crb">
            <h1 className="sr-only">{quickMatchScoringHeading}</h1>
            {endMatchDialog}
            {discardDialog}
            <ScoringStatusStrip lastAction={lastAction} />
            <BoardHeader title={[presetLabel, `${team1Name} v ${team2Name}`].filter(Boolean).join(' · ') || 'Cricket'} sportId="cricket"
              subtitle={`Innings ${innings} · Over ${ballsToOvers(currentScore.balls)}${target !== null ? ` · Chasing ${target + 1}` : ''}`}
              isLive={live.isLive} onFinish={requestEndMatch} />
            <ScoringNotice message={saveWarning} />
            <BoardOptionsSheet id="cricket-quick-options" open={cricketOptionsOpen} onClose={() => setCricketOptionsOpen(false)} onDiscard={requestDiscardQuickMatch}
              rulesSummary={[presetLabel || 'Cricket', (format?.overs ?? formatPreset?.overs) ? `${format?.overs ?? formatPreset?.overs} overs per innings` : null].filter(Boolean).join(' · ')}>
              <p className="text-xs">{timer.formatted}{isRefereeing ? ' \u00b7 Referee' : ''}</p>
            {/* Live broadcast control, held in a fixed-height slot so the score
                doesn't jump when the bar hydrates from null -> control. Gated on
                cloudAuthAvailable so offline builds (bar always null) don't reserve
                a permanent empty gap. */}
            {cloudAuthAvailable && (
              <div className="mono-live-slot">
                <LiveBroadcastBar
                  broadcast={live}
                  descriptor={liveDescriptor}
                  enabled={liveEnabled}
                  onEnableChange={setLiveEnabled}
                />
              </div>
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
                  onClick={() => setTrialBallUsed(true)}
                  className="mono-btn mt-2"
                  style={{ padding: '6px 16px', fontSize: '0.75rem', borderColor: 'var(--primary)', color: 'var(--primary)' }}
                >
                  Skip (Trial)
                </button>
              </div>
            )}

            {/* Batting team — Kit Craft hero (matches final-cricket.png) */}
            <section className="cricket-hero cricket-aggregate-hero mono-scorer-main-score" aria-label="Batting innings">
              <div className="cricket-who">
                <p><span>{currentName} batting</span><span> · Innings {innings}</span></p>
                {powerplay && <span className="cricket-moment">{powerplay.label}</span>}
              </div>
              <div className="ck-hero-top">
                <div className="ck-hero-figure">
                  <span className="ck-hero-score mono-scorer-score-value mono-score" data-testid="hero-score">
                    <span>{currentScore.runs}</span><span className="wk">/{currentScore.wickets}</span>
                    <span className="ck-hero-ov">({oversDisplay})</span>
                  </span>
                </div>
                <span className="ck-hero-crr">CRR {crr.toFixed(2)}</span>
              </div>
              {target !== null && (
                <div className="ck-hero-chase" data-testid="chase-need">
                  <span>
                    NEED <b className="need">{runsNeeded}</b> OFF <b>{ballsLeft === null ? '–' : ballsLeft}</b>
                  </span>
                  {ballsLeft !== null && ballsLeft > 0 && (
                    <span>RRR <b>{calculateRunRate(runsNeeded, ballsLeft).toFixed(2)}</b></span>
                  )}
                  <span className="ck-target">Target {target + 1}</span>
                </div>
              )}
            </section>

            {/* Opposition + this over — the facts card under the hero */}
            <section className="cricket-facts" aria-label="Innings facts">
              <div className="cricket-opposition">
                <span>{otherName}</span>
                <span>
                  <strong>{otherScore.balls > 0 || innings === 2 ? `${otherScore.runs}/${otherScore.wickets}` : 'Yet to bat'}</strong>
                  {(otherScore.balls > 0 || innings === 2) && <small>({otherOversDisplay})</small>}
                </span>
              </div>
              <div className="ck-over-row">
                <div className="ck-over-caption"><strong>{showOvers ? `Over ${overSummary.overNumber}` : 'Recent balls'}</strong><small>{overRuns} {overRuns === 1 ? 'run' : 'runs'}</small></div>
                <div className="mono-over-strip" role="group" aria-label="Over deliveries">
                  {overPips.map((p, i) => (
                    <span
                      key={`${i}-${p.label}`}
                      className={`mono-over-pip${p.kind === 'four' ? ' mono-over-pip-four' : p.kind === 'six' ? ' mono-over-pip-six' : p.kind === 'wicket' ? ' mono-over-pip-wicket' : ''}`}
                    >
                      {p.label}
                    </span>
                  ))}
                  {Array.from({ length: overEmptySlots }).map((_, i) => (
                    <span key={`e${i}`} className="mono-over-pip mono-over-pip-empty" aria-hidden="true" />
                  ))}
                </div>
              </div>
              {(freeHit || isLastMan) && (
                <div className="ck-cues">
                  {freeHit && <span className="ck-freehit">FREE HIT · run out only</span>}
                  {isLastMan && <span className="ck-lastman">Last man</span>}
                </div>
              )}
            </section>

            {/* Existing run and extra actions, in the cricket board dialect. */}
            <div className="mono-cricket-keypad cricket-aggregate-pad">
              <div className="mono-cricket-keys">
                {CRICKET_RUN_VALUES.filter((v) => v !== 5).map((r) => (
                  <button
                    key={r}
                    onClick={() => addRuns(r)}
                    className={`mono-cricket-key${r === 4 ? ' mono-cricket-key-four' : r === 6 ? ' mono-cricket-key-six' : ''}`}
                    style={{ touchAction: 'manipulation' }}
                    aria-label={r === 4 ? 'Four runs' : r === 6 ? 'Six runs' : `${r} run${r === 1 ? '' : 's'}`}
                  >
                    <span>{r}</span>
                    {(r === 4 || r === 6) && <small>{r === 4 ? 'FOUR' : 'SIX'}</small>}
                  </button>
                ))}
              </div>

              <div className="mono-cricket-keys mono-cricket-keys-sec">
                {CRICKET_RUN_VALUES.filter((v) => v === 5).map((r) => (
                  <button key={`run-${r}`} onClick={() => addRuns(r)} className="mono-cricket-key mono-cricket-key-sec" style={{ touchAction: 'manipulation' }} aria-label={`${r} runs`}>{r}</button>
                ))}
                {[
                  { type: 'wide', label: 'WD' },
                  { type: 'noBall', label: 'NB' },
                  { type: 'bye', label: 'BYE' },
                  { type: 'legBye', label: 'LB' },
                ].map((ex) => (
                  <button key={ex.type} onClick={() => addExtra(ex.type)} className="mono-cricket-key mono-cricket-key-sec" style={{ touchAction: 'manipulation' }}>
                    {ex.label}
                  </button>
                ))}
              </div>

              <div className="mono-cricket-out-line-row">
                <button onClick={addWicket} className="mono-cricket-out-line" style={{ touchAction: 'manipulation' }}>
                  {freeHit ? 'Run Out Only' : 'OUT'}
                </button>

              </div>
            </div>
            <BoardBar canUndo={cricketHistory.length > 0 && !scoringLocked}
              undoHint={(() => { const last = cricketHistory.at(-1); if (!last || !scores[last.key] || typeof last.innings !== 'number') return 'Previous delivery'; const balls = scores[last.key].balls; const legal = last.type !== 'extra' || last.extraType === 'bye' || last.extraType === 'legBye'; const overs = ballsToOvers(Math.max(0, balls - (legal ? 1 : 0))); return `Back to ${overs.includes('.') ? overs : `${overs}.0`} · Innings ${last.innings}`; })()}
              progress={<><span className="sb-progress-label">{innings === 2 ? 'Second innings' : 'First innings'}</span><span className="sb-progress-value">{lastBallLabel === null ? (presetLabel || 'Cricket') : `Last ball ${lastBallLabel}`}</span></>}
              onUndo={undoCricketAction} sheetId="cricket-quick-options" sheetOpen={cricketOptionsOpen} onMore={() => setCricketOptionsOpen(true)} />
          </div>
        </div>
      );
    }

    // Side swap helpers — visual left/right, data stays the same
    const leftTeam = sidesSwapped ? 2 : 1;
    const rightTeam = sidesSwapped ? 1 : 2;
    const leftName = sidesSwapped ? team2Name : team1Name;
    const rightName = sidesSwapped ? team1Name : team2Name;
    // Accent by state: the team ahead is green; a tie shows both teams brown;
    // a trailing team is plain ink (black).
    const teamAccent = (mine, other) =>
      mine > other ? 'var(--primary)' : mine === other ? 'var(--se-color-warning)' : 'var(--se-color-ink)';

    // Goals-based scoring
    if (isGoals) {
      const leftScore = sidesSwapped ? gScore2 : gScore1;
      const rightScore = sidesSwapped ? gScore1 : gScore2;

      if (isKabaddi && kabaddiMatch) {
        const summary = <div className="sb-confirm-summary"><span>Kabaddi</span><strong>{matchTotals(kabaddiMatch).join('\u2013')}</strong></div>;
        return <>
          <h1 className="sr-only">{quickMatchScoringHeading}</h1>
          {renderEndMatchDialog({ className: 'sb-confirm', summary })}
          {renderDiscardDialog({ className: 'sb-confirm', summary })}
          <KabaddiLive key={liveMatchIdRef.current} initialMatch={kabaddiMatch} colourStyle={teamColourStyle}
            isLive={Boolean(live?.isLive)}
            title={`${team1Name} v ${team2Name}`} subtitle={kabaddiRulesLine(kabaddiMatch.state.rules)}
            onSave={commitKabaddi} onFinish={requestEndMatch} onDiscard={requestDiscardQuickMatch}
            notice={<ScoringNotice message={saveWarning || (kabaddiMatch.legacyScore ? 'Earlier score retained. Player history starts with raid tracking.' : '')} />}
            broadcast={cloudAuthAvailable ? <LiveBroadcastBar broadcast={live} descriptor={liveDescriptor} enabled={liveEnabled} onEnableChange={setLiveEnabled} /> : null} />
        </>;
      }

      if (teamColourOn) {
        const halves = [leftTeam, rightTeam].map((team) => ({
          key: team === 1 ? 'a' : 'b', team, name: getTeamLabel(team), score: team === 1 ? gScore1 : gScore2,
        }));
        const last = gScoreHistory.at(-1);
        const undoHint = last ? `back to ${halves.map(h => Math.max(0, h.score - (last.team === h.team ? last.value : 0))).join('–')}` : '';
        const boardScore = halves.map(h => h.score).join('–');
        const status = periodTime ? `${periodTime.label}${periodTime.paused && periodState.phase === 'playing' ? ' · paused' : ''}` : isTimeUp ? (sport === 'basketball' && needsDecidingScore ? 'Deciding score needed' : 'Full Time') : isPointsMode ? goalsPeriodLabel : '';
        const summary = <div className="sb-confirm-summary"><span>{sportConfig.name}{status ? ` · ${status}` : ''}</span><strong>{boardScore}</strong></div>;
        return <>
          <h1 className="sr-only">{quickMatchScoringHeading}</h1>
          {renderEndMatchDialog({ className: 'sb-confirm', summary })}
          {renderDiscardDialog({ className: 'sb-confirm', summary })}
          <TeamGoalsBoard
            sportConfig={sportConfig}
            title={`${team1Name} v ${team2Name}`}
            subtitle={`${isTimedMode ? `${goalsPeriodLabel} · ` : ''}${goalsDrawAllowed ? 'Draws allowed' : 'No draws'}`}
            colourStyle={teamColourStyle} halves={halves}
            clock={timerDisplay} clockLabel={isTimedMode ? 'Time remaining' : 'Time elapsed'}
            status={status} isTimeUp={!periodState && isTimeUp} scoringLocked={scoringLocked}
            lastLine={lastAction ? `${lastAction} · ${boardScore}` : 'Choose a scoring action for either team'}
            momentTeam={last && (lastAction === `${getTeamLabel(last.team)} · All Out (+2)` || (sport === 'basketball' && last.value > 0 && lastAction === `${getTeamLabel(last.team)} +${last.value}`) || (!sportConfig.config.quickButtons?.length && last.value > 0 && lastAction === `${getTeamLabel(last.team)} +${last.value} ${scoringUnit}${last.value === 1 ? '' : 's'}`)) ? last.team : undefined}
            actionCount={periodState?.history.length ?? gScoreHistory.length} canUndo={periodState ? periodState.history.length > 0 : gScoreHistory.length > 0} undoHint={periodState ? "Previous action" : undoHint}
            isLive={Boolean(live?.isLive)} onScore={addGoal} onUndo={undoGoal}
            onSwap={handleSideSwap} onCorrect={(team) => adjustGoalScore(team, -1)}
            onFinish={requestEndMatch} onDiscard={requestDiscardQuickMatch}
            periodControls={periodState && <GoalsPeriodControls state={periodState} remaining={periodTime.remaining} onAction={applyGoalPeriod} onFinish={requestEndMatch} locked={completion.locked} tied={gScore1 === gScore2} />}
            period={periodState}
            notice={<ScoringNotice message={saveWarning} />}
            live={cloudAuthAvailable ? <LiveBroadcastBar broadcast={live} descriptor={liveDescriptor} enabled={liveEnabled} onEnableChange={setLiveEnabled} /> : null}
          />
        </>;
      }

      const goalHalves = [
        { side: 'left', name: leftName, score: leftScore, team: leftTeam, accent: teamAccent(leftScore, rightScore), leading: leftScore > rightScore },
        { side: 'right', name: rightName, score: rightScore, team: rightTeam, accent: teamAccent(rightScore, leftScore), leading: rightScore > leftScore },
      ];
      return (
        <div className="mono-scorer-screen mono-arena-screen">
          <div className="mono-scorer-shell">
            <h1 className="sr-only">{quickMatchScoringHeading}</h1>
            {endMatchDialog}
            {discardDialog}
            <ScoringNotice message={saveWarning} />
            <ScoringStatusStrip lastAction={lastAction} />
            {/* Top spine */}
            <div className="mono-scorer-topbar">
              <span className="text-sm font-swiss" style={{ color: 'var(--se-color-ink-muted)' }}>{sportConfig?.name || 'Match'}</span>
              <span className="text-sm font-mono" style={{ color: timerColor, fontWeight: 700 }}>
                {isTimeUp ? "Time's up!" : timerDisplay}
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <span className="mono-badge mono-badge-live">{isPointsMode ? `First to ${format.target}` : 'Live'}</span>
              </span>
            </div>

            {/* Live broadcast control, held in a fixed-height slot so the score
                doesn't jump when the bar hydrates from null -> control. Gated on
                cloudAuthAvailable so offline builds (bar always null) don't reserve
                a permanent empty gap. */}
            {cloudAuthAvailable && (
              <div className="mono-live-slot">
                <LiveBroadcastBar
                  broadcast={live}
                  descriptor={liveDescriptor}
                  enabled={liveEnabled}
                  onEnableChange={setLiveEnabled}
                />
              </div>
            )}

            {/* Arena: two full-bleed halves; whole half = +1 */}
            <div className="mono-arena-grid">
              {goalHalves.map((h) => (
                <div className="mono-arena-col" key={h.side}>
                  {hasQuickButtons ? (
                    // Quick buttons below own scoring; the half is a pure score
                    // display. Render a non-interactive element (NOT a disabled
                    // button, which drops out of the a11y tree) so screen readers
                    // still announce the team + score.
                    <div
                      className="mono-arena-half mono-arena-half-display"
                      data-leading={h.leading ? 'true' : 'false'}
                      style={{ '--score-accent': h.accent }}
                      aria-label={`${h.name}: ${h.score}`}
                    >
                      <span className="mono-arena-overline" style={{ color: h.accent }}>{h.name}</span>
                      <span className="mono-arena-num mono-score" style={{ color: h.accent }}>{h.score}</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="mono-arena-half"
                      data-leading={h.leading ? 'true' : 'false'}
                      onClick={() => addGoal(h.team)}
                      disabled={scoringLocked}
                      style={{ '--score-accent': h.accent, touchAction: 'manipulation' }}
                      aria-label={`Add 1 to ${h.name}`}
                    >
                      <span className="mono-arena-overline" style={{ color: h.accent }}>{h.name}</span>
                      <span className="mono-arena-num mono-score" style={{ color: h.accent }}>{h.score}</span>
                      <span className="mono-arena-hint">Tap +1</span>
                    </button>
                  )}
                  {hasQuickButtons && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center', marginTop: 8 }}>
                      {quickButtons.map((btn) => (
                        <button key={`${h.side}-${btn.label}`} onClick={() => addGoal(h.team, btn.value)} disabled={scoringLocked} className="mono-btn font-mono" style={{ padding: '10px 14px', fontSize: '0.8125rem', fontWeight: 800, touchAction: 'manipulation' }}>
                          {btn.label}
                        </button>
                      ))}
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'center', marginTop: 4 }}>
                    <CorrectionControls teamName={h.name} onMinus={() => adjustGoalScore(h.team, -1)} />
                  </div>
                </div>
              ))}
            </div>

            <ThumbActionBar
              canUndo={gScoreHistory.length > 0}
              onUndo={undoGoal}
              onSwap={handleSideSwap}
              onDiscard={requestDiscardQuickMatch}
              onEnd={requestEndMatch}
            />
          </div>
        </div>
      );
    }

    // Sets scoring (volleyball, badminton, etc.)
    const leftSetsWon = sets.filter(s => s.completed && (sidesSwapped ? s.score2 > s.score1 : s.score1 > s.score2)).length;
    const rightSetsWon = sets.filter(s => s.completed && (sidesSwapped ? s.score1 > s.score2 : s.score2 > s.score1)).length;
    const rawLeftSetScore = format.type === 'best-of'
      ? (sidesSwapped ? sets[currentSet]?.score2 || 0 : sets[currentSet]?.score1 || 0)
      : (sidesSwapped ? vScore2 : vScore1);
    const rawRightSetScore = format.type === 'best-of'
      ? (sidesSwapped ? sets[currentSet]?.score1 || 0 : sets[currentSet]?.score2 || 0)
      : (sidesSwapped ? vScore1 : vScore2);
    const leftSetScore = rawLeftSetScore;
    const rightSetScore = rawRightSetScore;
    const setHalves = [
      { side: 'left', name: leftName, score: leftSetScore, team: leftTeam, accent: teamAccent(leftSetScore, rightSetScore), leading: leftSetScore > rightSetScore, serving: tracksPointWinnerServe && servingTeam === leftTeam },
      { side: 'right', name: rightName, score: rightSetScore, team: rightTeam, accent: teamAccent(rightSetScore, leftSetScore), leading: rightSetScore > leftSetScore, serving: tracksPointWinnerServe && servingTeam === rightTeam },
    ];
    // Derive the win-by margin from the sport config / customization (the same
    // source completeSetIfNeeded uses) instead of hardcoding "2", so the displayed
    // rule matches the actual completion rule for sports that win by 1.
    // The target comes from the same rule too, so a deciding set reads e.g. "15 pts", not "25".
    const { target: setsTarget, winBy: setsWinBy } = getSetWinRule({ format, sportConfig, currentSet });
    const setsRule = format.type === 'best-of'
      ? `${setsTarget} pts · win by ${setsWinBy}`
      : `${format.target} pts · win by ${setsWinBy}`;

    if (teamColourOn) {
      // Direction E board (team colour). Same state and handlers as the classic screen below;
      // the board only renders them. Keys and band follow the team, not the side.
      const setUnit = format.setsRules?.unit || sportConfig?.config?.setLabel || 'Set';
      const { setPoint, matchPoint } = getSetPointState({
        format, sportConfig, currentSet,
        servingTeam,
        score1: sidesSwapped ? rightSetScore : leftSetScore,
        score2: sidesSwapped ? leftSetScore : rightSetScore,
        setsWon1: sidesSwapped ? rightSetsWon : leftSetsWon,
        setsWon2: sidesSwapped ? leftSetsWon : rightSetsWon,
      });
      const pointCue = setPoint.length === 2
        ? `Next point wins the ${matchPoint.length === 2 ? 'match' : setUnit.toLowerCase()}`
        : setPoint.length === 1
          ? `${matchPoint.length ? 'Match' : setUnit} point · ${getTeamLabel(setPoint[0])}`
          : '';
      const boardHalves = setHalves.map((h) => ({
        key: h.team === 1 ? 'a' : 'b',
        team: h.team,
        name: h.name,
        score: h.score,
        serving: Boolean(h.serving),
      }));
      // Every history entry snapshots the score BEFORE its action, so undo can say exactly
      // where it goes back to (true for points and corrections alike).
      const lastEntry = vScoreHistory[vScoreHistory.length - 1];
      const undoScores = lastEntry && (format.type === 'best-of' && Array.isArray(lastEntry.sets)
        ? lastEntry.sets[lastEntry.currentSet || 0] || { score1: 0, score2: 0 }
        : { score1: lastEntry.vScore1 ?? 0, score2: lastEntry.vScore2 ?? 0 });
      const undoHint = undoScores
        ? `back to ${boardHalves.map((h) => (h.team === 1 ? undoScores.score1 : undoScores.score2)).join('\u2013')}`
        : '';
      const setHistory = format.type === 'best-of'
        ? sets.filter((s) => s.completed).map((s, i) => {
          const winnerTeam = s.score1 > s.score2 ? 1 : 2;
          const scoreOf = (team) => (team === 1 ? s.score1 : s.score2);
          return {
            label: `${setUnit} ${i + 1}`,
            left: scoreOf(boardHalves[0].team),
            right: scoreOf(boardHalves[1].team),
            winnerKey: winnerTeam === 1 ? 'a' : 'b',
            winnerName: getTeamLabel(winnerTeam),
          };
        })
        : [];
      const boardStatus = format.type === 'best-of'
        ? [`${setUnit} ${currentSet + 1}`, `${setUnit}s ${leftSetsWon}–${rightSetsWon}`]
        : [`First to ${format.target}`];
      if (format.setsRules?.version === 1 && servingTeam == null) boardStatus.push('Server unknown');
      if (format.setsRules?.version === 1 && endChangeDue(format.setsRules, currentSet, format.type === 'best-of' ? sets[currentSet] : { score1: vScore1, score2: vScore2 })) boardStatus.push('Ends changed');
      const boardScore = boardHalves.map((h) => h.score).join('–');
      const lastPointScore = format.type === 'best-of'
        ? sets[lastEntry?.currentSet || 0]
        : { score1: vScore1, score2: vScore2 };
      // Undo keeps the preceding action's pre-score snapshot, even across a set boundary.
      const restoredPoint = lastAction === 'Undid last point' && lastEntry && undoScores && lastPointScore
        && lastPointScore.score1 === undoScores.score1 + (lastEntry.team === 1 ? 1 : 0)
        && lastPointScore.score2 === undoScores.score2 + (lastEntry.team === 2 ? 1 : 0);
      const lastWasPoint = lastEntry
        && (lastAction === `${getTeamLabel(lastEntry.team)} +1 ${scoringUnit}` || restoredPoint);
      const lastWonSet = lastWasPoint && format.type === 'best-of' && lastEntry.currentSet < currentSet
        ? setHistory.at(-1) : null;
      const lastPointLine = lastWonSet
        ? `${lastWonSet.label} to ${lastWonSet.winnerName} · ${lastWonSet.left}–${lastWonSet.right}`
        : `Last: point ${getTeamLabel(lastEntry?.team)} · ${boardScore}`;
      // The dialogs say exactly which score they act on, in the board's order.
      const dialogSummary = (
        <div className="sb-confirm-summary">
          <span>{boardStatus.join(' · ')}</span>
          <strong>{boardScore}</strong>
        </div>
      );
      return (
        <>
          <h1 className="sr-only">{quickMatchScoringHeading}</h1>
          {renderEndMatchDialog({ className: 'sb-confirm', summary: dialogSummary })}
          {renderDiscardDialog({ className: 'sb-confirm', summary: dialogSummary })}
          <TeamSetsBoard
            title={`${team1Name} v ${team2Name}`}
            subtitle={`${sportConfig?.name || 'Match'} \u00b7 ${setsRule}`}
            setUnit={setUnit}
            sportColour={sportConfig?.config?.setLabel ? sportIdentity(sport)?.core : undefined}
            isLive={Boolean(live?.isLive)}
            colourStyle={teamColourStyle}
            halves={boardHalves}
            progressLabel={boardStatus[0]}
            progressValue={format.type === 'best-of' ? `${leftSetsWon} – ${rightSetsWon}` : timer.formatted}
            progressDetail={format.type === 'best-of' ? timer.formatted : undefined}
            meta={boardStatus.slice(format.type === 'best-of' ? 2 : 1)}
            pointCue={pointCue}
            setHistory={setHistory}
            lastLine={lastWasPoint
              ? lastPointLine
              : lastAction}
            canUndo={vScoreHistory.length > 0}
            undoHint={undoHint}
            onUndo={undoPoint}
            onPoint={addPoint}
            onSwap={handleSideSwap}
            onCorrect={(team) => adjustSetScore(team, -1)}
            onDiscard={requestDiscardQuickMatch}
            onFinish={requestEndMatch}
            options={format.setsRules?.version === 1 && (
              <ServerChoice label={format.setsRules.serviceMode === 'alternating' ? `First server this ${setUnit.toLowerCase()}` : 'Serving team'} value={format.setsRules.serviceMode === 'alternating' ? firstServerForSet(format.setsRules, currentSet, sets) : servingTeam} onChange={chooseSetServer} names={[team1Name, team2Name]} />
            )}
            notice={<ScoringNotice message={saveWarning} />}
            live={cloudAuthAvailable ? (
              <LiveBroadcastBar
                broadcast={live}
                descriptor={liveDescriptor}
                enabled={liveEnabled}
                onEnableChange={setLiveEnabled}
              />
            ) : null}
          />
        </>
      );
    }

    return (
      <div className="mono-scorer-screen mono-arena-screen">
        <div className="mono-scorer-shell">
          <h1 className="sr-only">{quickMatchScoringHeading}</h1>
          {endMatchDialog}
          {discardDialog}
          <ScoringNotice message={saveWarning} />
          <ScoringStatusStrip lastAction={lastAction} />
          {/* Top spine */}
          <div className="mono-scorer-topbar">
            <span className="text-sm font-swiss" style={{ color: 'var(--se-color-ink-muted)' }}>{sportConfig?.name || 'Match'}</span>
            <span className="text-sm font-mono" style={{ color: 'var(--se-color-ink-muted)', fontWeight: 700 }}>{timer.formatted}</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <span className="mono-badge mono-badge-live">
                {format.type === 'best-of' ? `Set ${currentSet + 1} of ${format.sets}` : `First to ${format.target}`}
              </span>
            </span>
          </div>

          {/* Live broadcast control, held in a fixed-height slot so the score
              doesn't jump when the bar hydrates from null -> control. Gated on
              cloudAuthAvailable so offline builds don't reserve a permanent gap. */}
          {cloudAuthAvailable && (
            <div className="mono-live-slot">
              <LiveBroadcastBar
                broadcast={live}
                descriptor={liveDescriptor}
                enabled={liveEnabled}
                onEnableChange={setLiveEnabled}
              />
            </div>
          )}

          {/* Seam: sets-won tally + rule */}
          <div className="mono-arena-seam">
            {format.type === 'best-of' && (
              <span><b>{leftSetsWon}</b> &ndash; <b>{rightSetsWon}</b> sets</span>
            )}
            <span className="mono-arena-seam-rule">{setsRule}</span>
          </div>

          {/* Arena: two full-bleed halves; whole half = +1 point */}
          <div className="mono-arena-grid">
            {setHalves.map((h) => (
              <div className="mono-arena-col" key={h.side}>
                <button
                  type="button"
                  className="mono-arena-half"
                  data-leading={h.leading ? 'true' : 'false'}
                  onClick={() => addPoint(h.team)}
                  style={{ '--score-accent': h.accent, touchAction: 'manipulation' }}
                  aria-label={`Add point for ${h.name}`}
                >
                  <span className="mono-arena-overline" style={{ color: h.accent }}>
                    {h.serving ? '● ' : ''}{h.name}
                  </span>
                  <span className="mono-arena-num mono-score" style={{ color: h.accent }}>{h.score}</span>
                  <span className="mono-arena-hint">Tap +1</span>
                </button>
                <div style={{ display: 'flex', justifyContent: 'center', marginTop: 4 }}>
                  <CorrectionControls teamName={h.name} onMinus={() => adjustSetScore(h.team, -1)} />
                </div>
              </div>
            ))}
          </div>

          <ThumbActionBar
            canUndo={vScoreHistory.length > 0}
            onUndo={undoPoint}
            onSwap={handleSideSwap}
            onDiscard={requestDiscardQuickMatch}
            onEnd={requestEndMatch}
          />
        </div>
      </div>
    );
  }

  // === RESULT PHASE: the Kit Finish (plan 2026-10-22 §9 S3, Kit Craft polish 2026-12-06) ===
  // The saved result becomes one display model (finishModel.js); winner and margins come from the
  // persisted scores. Rematch keeps the teams and their colours (PR #180) for a just-finished
  // match; a reopened result (History passes state.reopened) has no Rematch. Details open a sheet only when persisted
  // detail exists — never a dead button.
  const finishModel = finishFromQuickResult(result, {
    kind: isCricket ? 'cricket' : isGoals ? 'goals' : 'sets',
    unit: scoringUnit,
    maxWickets,
  });
  const resultFormat = result?.format || format;
  const finishMeta = [
    isCricket && resultFormat?.overs ? `${resultFormat.overs} overs` : null,
    !isCricket && !isGoals && resultFormat?.type === 'best-of' ? `Best of ${resultFormat.sets || 3}` : null,
    formatDuration(result?.elapsedSeconds),
  ].filter(Boolean).join(' · ');
  const hasResultDetails = finishHasDetails(finishModel);
  const detailsLabel = isCricket ? 'Full scorecard' : isGoals ? 'Match details' : 'Scorecard';
  // The nav row stays one line at 360: short visible label, full wording spoken.
  const detailsShortLabel = isGoals && !isCricket ? 'Details' : 'Scorecard';

  return (
    <>
    <KitFinish
      model={finishModel}
      date={result?.completedAt || result?.date}
      venue={result?.venue}
      sportId={sport}
      sportName={sportConfig?.name}
      meta={finishMeta || undefined}
      team1Colour={result?.team1Color}
      team2Colour={result?.team2Color}
      primary={reopenedResult ? undefined : { label: 'Rematch', onClick: () => {
        if (isTennis || (isCricket && format.totalInnings === 4)) {
          if (startMatch()) {
            completion.reset();
            resetScoringStarted();
          }
        } else {
          resetMatchState('scoring');
        }
      } }}
      secondary={[
        ...(hasResultDetails ? [{ label: detailsShortLabel, ariaLabel: detailsLabel, onClick: () => setDetailsOpen(true) }] : []),
        { label: 'History', onClick: () => navigate('/history') },
        { label: 'Home', onClick: () => navigate('/app') },
      ]}
      notices={(
        <>
          {saveWarning && <div className="mono-alert mono-alert-danger">{saveWarning}</div>}
          {result && !saveWarning && <p className="kit-fin-note" role="status">Match saved to History on this device.</p>}
          <MatchSyncStatus clientMatchId={result?.clientMatchId || (result ? buildQuickMatchClientId(sport, result.id) : undefined)} quickMatchId={result?.id} />
        </>
      )}
    />
    {hasResultDetails && (
      <MonoSheet open={detailsOpen} onClose={() => setDetailsOpen(false)} title={detailsLabel}>
        <KitFinishDetails
          model={finishModel}
          metaLine={[sportConfig?.name, finishMeta].filter(Boolean).join(' · ')}
          date={result?.completedAt || result?.date}
          venue={result?.venue}
        />
      </MonoSheet>
    )}
    </>
  );
}














