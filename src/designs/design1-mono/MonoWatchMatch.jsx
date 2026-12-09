import { getHomePath } from '../../utils/appEntry';
import { useAuth } from '../../hooks/useAuth';
import { clockRemaining, formatPeriodClock } from '../../utils/goalsPeriods';
import { isAbandoned } from '../../utils/matchOutcome';
import KabaddiWatch from './live/KabaddiWatch';
import { kabaddiWatchMatch } from '../../utils/kabaddiBroadcast';
// PUBLIC spectator page for /live/:token — no sign-in required.
//
// ── EGRESS / CACHING-EFFICIENT SPLIT-QUERY CONTRACT ────────────────────────
// The ONLY per-point reactive surface is the tiny denormalized snapshot:
//   useQuery(api.live.getByToken, { token })   → re-runs each point, but Convex
//   caches the result so fan-out to many spectators is cheap. It drives the
//   pinned scorebug (score / sets / serve / period / LIVE-PAUSED-FINAL).
// Team & player NAMES come from a SEPARATE read-once query:
//   useQuery(api.live.getMeta, { token })       → changes ~never (effectively
//   read-once); names are deliberately kept OFF the hot snapshot path.
// The event log is loaded ON DEMAND and paginated — never read whole, never
// reactive into the scorebug:
//   usePaginatedQuery(api.live.listEvents, { token }, { initialNumItems: 30 })
// (api.live.eventsSince exists and is bounded, but the paginated feed is
// preferred.) ONLY the Feed consumes this paginated result; the Scorecard and
// Stats tabs are driven entirely by the always-current getByToken snapshot.
// ───────────────────────────────────────────────────────────────────────────

import { useCallback, useState, useEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import { useParams, useLocation, useNavigate, Link } from 'react-router-dom';
import { useQuery, usePaginatedQuery, useConvexConnectionState } from 'convex/react';
import { api } from '../../../convex/_generated/api';
import { BrandMark, SportBadge } from './kit/KitParts';
import { sportIdentityVars } from '../../lib/sportIdentity';
import SpectatorOptions from './live/SpectatorOptions';
import BroadcastTeams from './live/BroadcastTeams';
import LiveStatusPill from './live/LiveStatusPill';
import ReportMatch from './live/ReportMatch';
import { getSportById } from '../../models/sportRegistry';
import './kit/history.css';
import './kit/live.css';
import './live/watchMatch.css';
import TvScoreboard from './live/TvScoreboard';
import { useTvControls } from './live/useTvControls';
import ShareScoreCardButton from './components/ShareScoreCardButton';

const STALE_MS = 90000;

const TABS = ['Feed', 'Scorecard', 'Stats'];

// How long a spectator waits on the skeleton before we offer a retry. A healthy
// link answers in well under a second; 10s is long enough for a slow court
// connection and short enough that nobody stares at grey bars wondering.
const SNAPSHOT_WAIT_MS = 10000;

/**
 * Derives a coarse connection status from Convex's connectionState() for the
 * spectator banner. This page is only ever mounted under a ConvexProvider, so
 * `useConvexConnectionState()` is always safe to call here.
 *
 *   'online'        → socket connected (or never-yet-connected first load)
 *   'reconnecting'  → dropped after connecting, still retrying within bounds
 *   'offline'       → sustained outage (retries exhausted the calm window)
 */
function deriveConnectionStatus(state) {
  if (!state || state.isWebSocketConnected) return 'online';
  if (!state.hasEverConnected) return 'online';
  if (state.connectionRetries > 0 && state.connectionRetries < 8) return 'reconnecting';
  return 'offline';
}

function ConnectionBanner({ status }) {
  if (status === 'online') return null;
  return <p className="watch-connection" role="status" aria-live="polite">
    {status === 'reconnecting' ? 'Reconnecting to live updates…' : 'You’re offline — scores may be out of date'}
  </p>;
}

ConnectionBanner.propTypes = {
  status: PropTypes.oneOf(['online', 'reconnecting', 'offline']).isRequired,
};

/** Format an absolute epoch-ms timestamp as a short wall clock (HH:MM). */
function formatClock(at) {
  if (typeof at !== 'number' || !Number.isFinite(at)) return '';
  const d = new Date(at);
  const hh = d.getHours().toString().padStart(2, '0');
  const mm = d.getMinutes().toString().padStart(2, '0');
  return `${hh}:${mm}`;
}

export function PinnedScorebug({ snapshot, meta, now, options, connectionStatus = 'online' }) {
  const sport = getSportById(snapshot.sport);
  const { periodClock: clock, periodLabel, status } = snapshot;
  const final = status === 'final';
  const paused = status === 'paused' || (clock
    ? clock.startedAt == null || clock.phase !== 'playing'
    : now - snapshot.lastEventAt > STALE_MS);
  // A dropped connection outranks Live/Paused, as on TV (#317); a terminal Final/Abandoned stays.
  const connectionWord = connectionStatus === 'offline' ? 'Offline' : connectionStatus === 'reconnecting' ? 'Reconnecting' : null;
  const statusWord = isAbandoned(snapshot) ? 'Abandoned' : final ? 'Final' : connectionWord ?? (paused ? 'Paused' : 'Live');
  const badge = statusWord.toUpperCase();
  const unit = ['badminton', 'tabletennis'].includes(snapshot.sport) ? 'games' : 'sets';
  let period = periodLabel || (sport.engine === 'sets' ? `${snapshot.setsA}–${snapshot.setsB} ${unit}` : '');
  if (snapshot.sport === 'cricket' && periodLabel && snapshot.currentUnit) period = `Innings ${snapshot.currentUnit}`;
  if (clock) {
    const time = final ? `${formatPeriodClock(clock.playedSeconds ?? clock.elapsed)} played` :
      clock.startedAt == null ? 'paused' : formatPeriodClock(clockRemaining(clock, now));
    period = [period, time].filter(Boolean).join(' · ');
  }
  if (isAbandoned(snapshot)) period = [period, 'No result'].filter(Boolean).join(' · ');
  return (
    <header aria-label="Match scorebug" className="watch-score">
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {meta?.teamA?.name ?? 'Team A'} {snapshot.pointsA}, {meta?.teamB?.name ?? 'Team B'} {snapshot.pointsB}. {periodLabel}. {final && isAbandoned(snapshot) ? 'abandoned' : badge.toLowerCase()}.
      </p>
      <div className="watch-heading">
        <SportBadge sportId={snapshot.sport} />
        <div><h1>{sport.name}</h1>{period && <p>{period}</p>}</div>
        <LiveStatusPill status={statusWord} />
        {options}
      </div>
      <BroadcastTeams snapshot={snapshot} meta={meta} cricketMode={snapshot.sport === 'cricket' ? 'hero' : 'full'} />
    </header>
  );
}
PinnedScorebug.propTypes = { snapshot: PropTypes.object.isRequired, meta: PropTypes.object, now: PropTypes.number.isRequired, options: PropTypes.node, connectionStatus: PropTypes.oneOf(['online', 'reconnecting', 'offline']) };

/**
 * The Feed: list of public events (timestamp + description + score-after),
 * mapped straight from the paginated public event rows.
 *
 * NOTE ON ORDER: `api.live.listEvents` is now `.order("desc")`, so the first
 * paginated page is the NEWEST plays — a spectator lands on the live tail — and
 * `loadMore` pages BACKWARD into history (older plays appended below). The rows
 * are rendered as-returned (newest first); no client reversal.
 */
function FeedPanel({ events, nameA, nameB, loadMore, canLoadMore }) {
  const rows = events;

  if (rows.length === 0) {
    return (
      <p className="watch-empty">
        No plays yet.
      </p>
    );
  }

  return (
    <section aria-label="Commentary feed">
      <ol className="watch-feed">
        {rows.map((e) => {
          const team = e.team === 'A' ? nameA : e.team === 'B' ? nameB : null;
          // servingAfter names the team holding serve once this event settled.
          const server = e.servingAfter === 'A' ? nameA : e.servingAfter === 'B' ? nameB : null;
          const description =
            e.type === 'serve_change'
              ? `Serve → ${server ?? team ?? 'next server'}`
              : e.type === 'correction'
                // value is the signed adjustment (e.g. -1); show its magnitude.
                ? `Correction · ${team ?? 'point'} −${Math.abs(Number(e.value) || 0)}`
                : e.type === 'point'
                  ? `${team ?? 'Point'} +${e.value}`
                  : e.type === 'undo'
                    ? 'Correction (undo)'
                    : e.type.replace(/_/g, ' ');
          return (
            <li key={e.seq}>
              <time>{formatClock(e.at)}</time>
              <span>{e.commentary || description}</span>
              <strong>{e.runningA}–{e.runningB}</strong>
            </li>
          );
        })}
      </ol>
      {canLoadMore ? (
        <button
          type="button"
          onClick={() => loadMore(30)}
          className="se-ctl watch-load">
          Load earlier plays
        </button>
      ) : null}
    </section>
  );
}

FeedPanel.propTypes = {
  events: PropTypes.arrayOf(PropTypes.object).isRequired,
  nameA: PropTypes.string.isRequired,
  nameB: PropTypes.string.isRequired,
  loadMore: PropTypes.func.isRequired,
  canLoadMore: PropTypes.bool.isRequired,
};

/**
 * The share-card model for a final spectator snapshot, drawn only from what the public
 * snapshot shows. Sets and goals sports name their winner from decided totals; cricket
 * snapshots carry runs only (no wickets, balls, overs or verdict), so a margin or even a
 * winner would be invented — cricket always shares a neutral score-only card.
 */
export function finalShareModel(snapshot, nameA, nameB) {
  const sportConfig = getSportById(snapshot.sport);
  const engine = sportConfig?.engine;
  const setSport = engine === 'sets';
  const cricket = !setSport && engine === 'custom-cricket';
  if (cricket) {
    return {
      model: {
        outcome: 'draw',
        winnerSide: null,
        headline: 'Match complete',
        detail: snapshot.periodLabel || null,
        team1: { name: nameA, score: String(snapshot.pointsA), unit: null },
        team2: { name: nameB, score: String(snapshot.pointsB), unit: null },
        chips: [],
        ariaSummary: `${nameA} ${snapshot.pointsA}, ${nameB} ${snapshot.pointsB}. Match complete.`,
      },
      sportId: snapshot.sport,
      sportName: sportConfig?.name,
      meta: snapshot.periodLabel,
    };
  }
  const unit = ['badminton', 'tabletennis'].includes(snapshot.sport) ? 'Game' : 'Set';
  const a = setSport ? snapshot.setsA : snapshot.pointsA;
  const b = setSport ? snapshot.setsB : snapshot.pointsB;
  const decided = a !== b;
  const winnerSide = a > b ? 'team1' : b > a ? 'team2' : null;
  const scoringUnit = sportConfig?.config?.scoringUnit || 'point';
  const chips = setSport
    ? (snapshot.setScores || []).map(({ a: sa, b: sb }, i) => ({
      key: `set-${i + 1}`,
      label: `${unit} ${i + 1}`,
      score: `${sa}–${sb}`,
      side: sa === sb ? null : sa > sb ? 'team1' : 'team2',
    }))
    : [];
  return {
    model: {
      outcome: decided ? 'win' : 'draw',
      winnerSide,
      headline: winnerSide ? (winnerSide === 'team1' ? nameA : nameB) : 'Match drawn',
      detail: decided && !setSport ? `Won by ${Math.abs(a - b)} ${scoringUnit}${Math.abs(a - b) === 1 ? '' : 's'}` : null,
      team1: { name: nameA, score: String(a), unit: null },
      team2: { name: nameB, score: String(b), unit: null },
      chips,
      ariaSummary: `${nameA} ${a}, ${nameB} ${b}. ${winnerSide ? `${winnerSide === 'team1' ? nameA : nameB} won` : 'Match drawn'}.`,
    },
    sportId: snapshot.sport,
    sportName: sportConfig?.name,
    meta: snapshot.periodLabel,
  };
}

/**
 * The end-game share control for spectators: when the snapshot is final, the same live totals
 * become a Kit Craft score card through the shared sheet. Drawn only from the public snapshot,
 * so it never leaks anything the watch does not already show.
 */
export function FinalShare({ snapshot, nameA, nameB }) {
  const card = finalShareModel(snapshot, nameA, nameB);
  return (
    <div style={{ marginTop: 12 }}>
      <ShareScoreCardButton card={card} />
    </div>
  );
}

FinalShare.propTypes = { snapshot: PropTypes.object.isRequired, nameA: PropTypes.string.isRequired, nameB: PropTypes.string.isRequired };

/** All rows come from the same public snapshot, including after an undo. */
function ScorecardPanel({ snapshot, nameA, nameB }) {  const { sport, setScores = [], pointsA, pointsB, periodLabel, periodClock } = snapshot;
  const setSport = getSportById(sport)?.engine === 'sets';
  const tennis = sport === 'tennis';
  const cricket = sport === 'cricket';
  const final = snapshot.status === 'final' && !isAbandoned(snapshot);
  const unit = ['badminton', 'tabletennis'].includes(sport) ? 'Game' : 'Set';
  const rows = [];
  if (setSport || periodClock) {
    setScores.forEach(({ a, b }, i) => {
      const label = setSport ? `${unit} ${i + 1}` : i >= periodClock.regulationCount
        ? `Extra ${i + 1 - periodClock.regulationCount}` : sport === 'football' ? `Half ${i + 1}` : `Q${i + 1}`;
      rows.push({ label, a, b });
    });
  }
  if (setSport) {
    if (snapshot.currentUnit > setScores.length) rows.push({ label: `${unit} ${snapshot.currentUnit}`, a: pointsA, b: pointsB });
    if (tennis && periodLabel) {
      const [a, b] = periodLabel.split('-');
      if (a !== undefined && b !== undefined) rows.push({ label: 'Game points', a, b });
    }
    rows.push({ label: unit === 'Game' ? 'Games won' : 'Sets won', a: snapshot.setsA, b: snapshot.setsB });
  } else rows.push({ label: cricket ? 'Runs' : final ? 'Final' : 'Total', a: pointsA, b: pointsB });
  const region = cricket ? 'Match summary' : setSport ? 'Set scores' : 'Line score';
  return <section className="watch-card" aria-label={region}>
    <table className="watch-table" aria-label={periodClock ? 'Period scores' : region}>
      <thead><tr><th scope="col">{setSport ? unit : periodClock ? 'Period' : 'Score'}</th>
        <th scope="col">{nameA}</th><th scope="col">{nameB}</th></tr></thead>
      <tbody>{rows.map(({ label, a, b }) => <tr key={label}>
        <th scope="row">{label}</th>
        <td data-winner={label === 'Final' && a > b || undefined}>{a}</td>
        <td data-winner={label === 'Final' && b > a || undefined}>{b}</td>
      </tr>)}</tbody>
    </table>
    {cricket && periodLabel && <p className="watch-note">{periodLabel}</p>}
    {setSport && !snapshot.servingTeam && !final && <p className="watch-note">Server unknown</p>}
    {final && <FinalShare snapshot={snapshot} nameA={nameA} nameB={nameB} />}
  </section>;
}
ScorecardPanel.propTypes = { snapshot: PropTypes.object.isRequired, nameA: PropTypes.string.isRequired, nameB: PropTypes.string.isRequired };

/**
 * Stats tab — authoritative aggregates from the always-current SNAPSHOT (never
 * the partial event page). Narrative stats that need the full ordered log (lead
 * changes, biggest run, scoring rate) are tracked in scoreeasy-rvc.
 */
function StatsPanel({ snapshot, nameA, nameB }) {
  const engine = getSportById(snapshot.sport)?.engine;
  const hasSets = engine === 'sets';
  const serving =
    snapshot.servingTeam === 'A' ? nameA : snapshot.servingTeam === 'B' ? nameB : '—';
  // Stable `id` keys — the labels embed team names, which can collide.
  const cells = [
    { id: 'a-points', label: `${nameA} points`, value: snapshot.pointsA },
    { id: 'b-points', label: `${nameB} points`, value: snapshot.pointsB },
    ...(hasSets ? [{ id: 'sets', label: 'Sets', value: `${snapshot.setsA}–${snapshot.setsB}` }] : []),
    { id: 'period', label: engine === 'goals' ? 'Match format' : 'Period', value: snapshot.periodLabel || (hasSets ? `#${snapshot.currentUnit}` : '—') },
    ...(hasSets ? [{ id: 'serving', label: 'Serving', value: serving }] : []),
  ];

  return (
    <section className="watch-card" aria-label="Match stats">
      <dl className="watch-stats">{cells.map(({ id, label, value }) =>
        <div key={id}><dt>{label}</dt><dd>{value}</dd></div>
      )}</dl>
    </section>
  );
}

StatsPanel.propTypes = {
  snapshot: PropTypes.object.isRequired,
  nameA: PropTypes.string.isRequired,
  nameB: PropTypes.string.isRequired,
};

/** Loading skeleton — neutral bars, no spinner. */
function WatchSkeleton() {
  return <div className="kit-screen watch-skeleton" aria-busy="true" aria-label="Loading match">
    <div className="watch-skeleton-heading" />
    <div className="broadcast-teams"><i /><i /></div>
  </div>;
}

/**
 * Kit-style dead-end card for the spectator page: a title, one plain sentence and the way out.
 * Both states below reuse it so a spectator is never left without a button.
 */
function WatchDeadEnd({ titleId, title, message, onRetry }) {
  const { isAuthenticated } = useAuth();
  return (
    <div className="kit-screen" data-screen="watch-dead-end" style={{ minHeight: '100vh', paddingTop: 72 }}>
      <section className="kit-card kit-empty" aria-labelledby={titleId}>
        <p className="watch-note">Live match</p>
        <h1 id={titleId} style={{ margin: 0, font: '800 1.3rem/1.15 var(--se-font-display)', letterSpacing: '-0.02em' }}>
          {title}
        </h1>
        <p>{message}</p>
        <div className="kit-btnstack">
          {onRetry ? (
            <button type="button" className="se-go" onClick={onRetry}>
              Try again
            </button>
          ) : null}
          <Link to={getHomePath(isAuthenticated)} className={onRetry ? 'se-ctl' : 'se-go'} style={{ textDecoration: 'none' }}>
            Go to Score Easy
          </Link>
        </div>
      </section>
    </div>
  );
}

WatchDeadEnd.propTypes = {
  titleId: PropTypes.string.isRequired,
  title: PropTypes.string.isRequired,
  message: PropTypes.string.isRequired,
  onRetry: PropTypes.func,
};

/**
 * getByToken resolved to null: an unknown token, a private match, a stopped share and a removed
 * match all read the same on purpose, so the page never confirms that a match exists.
 */
function UnavailableScreen() {
  return (
    <WatchDeadEnd
      titleId="watch-unavailable-title"
      title="This match is not being shared"
      message="The link may be old, or the scorer stopped sharing it."
    />
  );
}

/** The snapshot has not arrived within SNAPSHOT_WAIT_MS: slow or lost connection, not a missing match. */
function LoadFailedScreen({ onRetry }) {
  return (
    <WatchDeadEnd
      titleId="watch-load-failed-title"
      title="Can't load this match"
      message="Check your connection, then try again."
      onRetry={onRetry}
    />
  );
}

LoadFailedScreen.propTypes = { onRetry: PropTypes.func.isRequired };

/** A shared match in a sport this client cannot render (retired, or newer than this app). Never claims it is unshared. */
function UnsupportedSportScreen() {
  return (
    <WatchDeadEnd
      titleId="watch-unsupported-title"
      title="This match can't be displayed"
      message="This app can't show this sport yet. Update Score Easy, or open the link on another device."
    />
  );
}

/** Re-mounts the page on Try again so every query re-subscribes and the wait starts over. */
export default function MonoWatchMatch() {
  const { token } = useParams();
  const [attempt, setAttempt] = useState(0);
  // Keyed by token too, so each share link gets its own load budget on client-side navigation.
  return <WatchMatchPage key={`${token}:${attempt}`} onRetry={() => setAttempt((n) => n + 1)} />;
}

function WatchMatchPage({ onRetry }) {
  const { isAuthenticated } = useAuth();
  const { token } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const kiosk = new URLSearchParams(location.search).get('kiosk') === '1';
  const tv = new URLSearchParams(location.search).get('tv') === '1';
  const setTv = useCallback(enabled => {
    const params = new URLSearchParams(location.search);
    if (enabled) params.set('tv', '1');
    else params.delete('tv');
    navigate({ pathname: location.pathname, search: params.toString(), hash: location.hash }, { replace: true });
  }, [location.pathname, location.search, location.hash, navigate]);
  const exitTv = useCallback(() => setTv(false), [setTv]);
  useTvControls(tv, exitTv);
  const menuRef = useRef(null);
  const previousTv = useRef(tv);
  useEffect(() => {
    if (previousTv.current !== tv) menuRef.current?.focus();
    previousTv.current = tv;
  }, [tv]);

  // SPLIT-QUERY CONTRACT (see file header). getByToken is the only per-point
  // reactive surface; getMeta is read-once names; listEvents is paginated.
  const snapshot = useQuery(api.live.getByToken, { token });
  const meta = useQuery(api.live.getMeta, { token });
  const {
    results: events,
    status,
    loadMore,
  } = usePaginatedQuery(api.live.listEvents, tv ? 'skip' : { token }, { initialNumItems: 30 });

  // Drive the offline / reconnecting banner from Convex's live socket state.
  // Called unconditionally before the early returns to satisfy the Rules of
  // Hooks; this page is always mounted under a ConvexProvider.
  const connectionStatus = deriveConnectionStatus(useConvexConnectionState());

  const [viewerNow, setViewerNow] = useState(Date.now);
  useEffect(() => { const id = setInterval(() => setViewerNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  const [tab, setTab] = useState('Feed');
  const [ctaDismissed, setCtaDismissed] = useState(false);

  // Give the snapshot SNAPSHOT_WAIT_MS to arrive; after that the skeleton becomes a retry screen.
  // The timer only matters while the snapshot is undefined and is cleared the moment it lands.
  const [waitedOut, setWaitedOut] = useState(false);
  const waiting = snapshot === undefined;
  useEffect(() => {
    if (!waiting) return undefined;
    const id = setTimeout(() => setWaitedOut(true), SNAPSHOT_WAIT_MS);
    return () => clearTimeout(id);
  }, [waiting]);

  // useQuery returns undefined while loading, null when getByToken resolves to
  // not-found/private/removed. Skeleton on undefined (retry screen once the wait runs out);
  // unavailable on null.
  const waitingView = view => <>{tv && <button type="button" className="se-ctl" onClick={exitTv}>Exit TV view</button>}{view}</>;
  if (snapshot === undefined) return waitingView(waitedOut ? <LoadFailedScreen onRetry={onRetry} /> : <WatchSkeleton />);
  if (snapshot === null) return waitingView(<UnavailableScreen />);
  if (!getSportById(snapshot.sport)) return waitingView(<UnsupportedSportScreen />);

  const nameA = meta?.teamA?.name ?? 'Team A';
  const nameB = meta?.teamB?.name ?? 'Team B';
  const eventRows = events ?? [];
  const canLoadMore = status === 'CanLoadMore';
  const isKabaddi = snapshot.sport === 'kabaddi' && (snapshot.kabaddi !== undefined || snapshot.scorecardKind === 'kabaddi');
  const match = isKabaddi ? kabaddiWatchMatch(snapshot, meta, eventRows) : null;
  if (isKabaddi && !match) return waitingView(<UnsupportedSportScreen />);
  const options = (tv || !kiosk) && <SpectatorOptions buttonRef={menuRef} token={token} teamA={nameA} teamB={nameB}
    tv={tv} onSwitchView={setTv} />;
  if (tv) return <TvScoreboard snapshot={snapshot} meta={meta} match={match} now={viewerNow}
    options={options} connectionStatus={connectionStatus} />;
  const navigation = !kiosk && <nav className="watch-nav kit-top" aria-label="Site">
    <Link className="kit-brand" to={getHomePath(isAuthenticated)} aria-label="Score Easy home"><BrandMark />Score Easy</Link>
    <Link className="watch-link" to="/live">Live now</Link><Link className="watch-link" to="/play">Score a match</Link>
  </nav>;
  if (match) {
    const roster = ['A', 'B'].map(team => {
      const players = (meta?.players ?? []).filter(p => p.team === team);
      const names = Array(snapshot.kabaddi.rules.initialPlayers).fill('');
      players.forEach((p, i) => { const index = p.slotId ? Number(p.slotId.slice(1)) - 1 : i; if (index >= 0 && index < names.length) names[index] = p.name; });
      return names;
    });
    return <div className="watch-kabaddi" style={sportIdentityVars(snapshot.sport)}>
      <KabaddiWatch match={match} now={viewerNow} roster={roster} options={options} connectionStatus={connectionStatus}
        navigation={navigation} connection={<ConnectionBanner status={connectionStatus} />} />
      {canLoadMore && <div className="kw-load"><p>Showing loaded raids. Score and point totals include the whole match.</p><button type="button" className="se-ctl" onClick={() => loadMore(50)}>Load earlier raids</button></div>}
      <footer className="watch-footer"><ReportMatch token={token} /></footer>
    </div>;
  }


  return (
    <div className="kit-screen watch-page" style={sportIdentityVars(snapshot.sport)}>
      <div className="watch-pinned watch-wash">
        {navigation}
        <ConnectionBanner status={connectionStatus} />
        <PinnedScorebug snapshot={snapshot} meta={meta} now={viewerNow} options={options} connectionStatus={connectionStatus} />
      </div>
      {snapshot.sport === 'cricket' && (
        <div className="watch-cricket-facts">
          <BroadcastTeams snapshot={snapshot} meta={meta} cricketMode="facts" />
        </div>
      )}
      {!kiosk && <div className="kit-seg watch-tabs" role="tablist" aria-label="Match views">
        {TABS.map(label => <button type="button" key={label} role="tab" aria-selected={label === tab}
          style={{ minHeight: '44px' }} onClick={() => setTab(label)}>{label}</button>)}
      </div>}
      <main className="watch-body">
        {kiosk || tab === 'Scorecard' ? <ScorecardPanel snapshot={snapshot} nameA={nameA} nameB={nameB} /> :
          tab === 'Feed' ? <FeedPanel events={eventRows} nameA={nameA} nameB={nameB} loadMore={loadMore} canLoadMore={canLoadMore} /> :
            <StatsPanel snapshot={snapshot} nameA={nameA} nameB={nameB} />}
      </main>
      {!kiosk && <footer className="watch-footer">
        {!ctaDismissed && <section className="watch-invite" aria-label="Account invitation">
          <p>Save your matches — create a free account</p>
          <div><Link className="watch-link" to="/signup">Sign up</Link>
            <button type="button" className="watch-link" aria-label="Dismiss" onClick={() => setCtaDismissed(true)}>Dismiss</button></div>
        </section>}
        <ReportMatch token={token} />
      </footer>}
    </div>
  );
}

WatchMatchPage.propTypes = { onRetry: PropTypes.func.isRequired };
