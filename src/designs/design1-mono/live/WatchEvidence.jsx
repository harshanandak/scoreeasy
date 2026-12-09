import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { getHomePath } from '../../../utils/appEntry';
import { sportIdentityVars } from '../../../lib/sportIdentity';
import { resolveKabaddiRules } from '../../../utils/kabaddiRules';
import { kabaddiSnapshot, kabaddiWatchMatch } from '../../../utils/kabaddiBroadcast';
import { BrandMark } from '../kit/KitParts';
import { PinnedScorebug } from '../MonoWatchMatch';
import BroadcastTeams from './BroadcastTeams';
import KabaddiWatch from './KabaddiWatch';
import SpectatorOptions from './SpectatorOptions';
import TvScoreboard from './TvScoreboard';
import './watchMatch.css';

const NOW = 100000;
const META = {
  volleyball: { teamA: { name: 'Chennai Challengers' }, teamB: { name: 'Mumbai Mavericks' } },
  cricket: { teamA: { name: 'Chennai CC' }, teamB: { name: 'Mumbai CC' } },
  kabaddi: { teamA: { name: 'Chennai Raiders' }, teamB: { name: 'Mumbai Warriors' } },
};

function navigation() {
  return <nav className="watch-nav kit-top" aria-label="Site">
    <Link className="kit-brand" to={getHomePath(false)} aria-label="Score Easy home"><BrandMark />Score Easy</Link>
    <Link className="watch-link" to="/live">Live now</Link><Link className="watch-link" to="/play">Score a match</Link>
  </nav>;
}

function snapshotFor(sport, state) {
  const abandoned = state === 'abandoned';
  const finished = state === 'final';
  const status = abandoned ? 'final' : state;
  const resultType = abandoned ? 'abandoned' : finished ? 'decided' : 'undecided';
  if (sport === 'cricket') {
    return {
      sport, scorecardKind: 'cricket', status, resultType, pointsA: 168, pointsB: 142, setsA: 0, setsB: 0,
      setScores: [], currentUnit: 2, periodLabel: 'Mumbai CC 142/3 (16.4 ov) · Target 169', lastEventAt: NOW,
    };
  }
  return {
    sport, scorecardKind: 'sets', status, resultType, pointsA: finished ? 25 : 18, pointsB: finished ? 23 : 16,
    setsA: finished ? 3 : 1, setsB: 1,
    setScores: finished
      ? [{ a: 25, b: 21 }, { a: 22, b: 25 }, { a: 25, b: 20 }, { a: 25, b: 23 }]
      : [{ a: 25, b: 21 }, { a: 22, b: 25 }],
    servingTeam: 'A', currentUnit: finished ? 4 : 3, periodLabel: finished ? 'Set 4' : 'Set 3', lastEventAt: NOW,
  };
}

function kabaddiMatch(meta) {
  const rules = resolveKabaddiRules('standard');
  const mat = [Array.from({ length: rules.initialPlayers }, (_, i) => `A${i + 1}`), Array.from({ length: rules.initialPlayers }, (_, i) => `B${i + 1}`)];
  const kabaddi = {
    version: 1, rules, scores: [0, 1].map(() => ({ touch: 0, bonus: 0, tackleBase: 0, superTackleExtra: 0, allOut: 0, technical: 0, defenderOut: 0 })),
    mat, outQueue: [[], []], phase: 'playing', resumePhase: null, half: 1, nextRaidTeam: 0, raidNumber: 0,
    raidsByTeam: [0, 0], emptyStreak: [0, 0],
    clock: rules.end.kind === 'timed' ? { remainingAtAnchorMs: rules.end.halfMs, anchorMonotonicMs: NOW, running: true, persistedWallAnchor: null } : null,
    activeRaid: {
      id: 'evidence-raid', raidingTeam: 0, raiderSlotId: 'A1', raiderNamed: true, startMat: [rules.initialPlayers, rules.initialPlayers],
      bonusEligibleAtStart: Boolean(rules.bonus.enabled && rules.initialPlayers >= rules.bonus.minDefenders),
      superEligibleAtStart: Boolean(rules.superTackle && rules.initialPlayers <= rules.superTackle.maxDefenders),
      doOrDieAtStart: false,
      raidClock: { remainingAtAnchorMs: 25000, anchorMonotonicMs: NOW, running: true, persistedWallAnchor: null },
    },
    halfTimeScore: null, lastRaid: null, resultType: 'undecided',
  };
  return kabaddiWatchMatch({ pointsA: 0, pointsB: 0, kabaddi }, meta, []);
}

function PhoneEvidence({ sport, state, connectionStatus }) {
  const meta = META[sport];
  const snapshot = snapshotFor(sport, state);
  const options = <SpectatorOptions buttonRef={{ current: null }} token="EVIDENCE" teamA={meta.teamA.name} teamB={meta.teamB.name} tv={false} onSwitchView={() => {}} />;
  if (sport === 'kabaddi') {
    return <div className="watch-kabaddi" style={sportIdentityVars(sport)}>
      <KabaddiWatch match={kabaddiMatch(meta)} now={NOW} options={options} navigation={navigation()} connectionStatus={connectionStatus} />
    </div>;
  }
  return <div className="kit-screen watch-page" style={sportIdentityVars(sport)}>
    <div className="watch-pinned watch-wash">
      {navigation()}
      <PinnedScorebug snapshot={snapshot} meta={meta} now={NOW} options={options} connectionStatus={connectionStatus} />
    </div>
    {sport === 'cricket' && <div className="watch-cricket-facts"><BroadcastTeams snapshot={snapshot} meta={meta} cricketMode="facts" /></div>}
    <div className="kit-seg watch-tabs" role="tablist" aria-label="Match views">
      {['Feed', 'Scorecard', 'Stats'].map((label, index) => <button type="button" key={label} role="tab" aria-selected={index === 0}>{label}</button>)}
    </div>
    <main className="watch-body"><ul className="watch-feed"><li><time>7:42 pm</time><span>Point · {meta.teamA.name}</span><strong>{snapshot.pointsA}–{snapshot.pointsB}</strong></li></ul></main>
  </div>;
}

export default function WatchEvidence() {
  const params = new URLSearchParams(window.location.search);
  const sport = params.get('sport') || 'volleyball';
  const state = params.get('state') || 'live';
  const tv = params.get('tv') === '1';
  const meta = META[sport];
  const snapshot = snapshotFor(sport, state);
  const options = <SpectatorOptions buttonRef={{ current: null }} token="EVIDENCE" teamA={meta.teamA.name} teamB={meta.teamB.name} tv={tv} onSwitchView={() => {}} />;
  const match = useMemo(() => (sport === 'kabaddi' ? kabaddiMatch(meta) : null), [sport]);
  const connectionStatus = params.get('connection') || 'online';
  if (tv) return <TvScoreboard snapshot={snapshot} meta={meta} match={match} now={NOW} options={options} connectionStatus={connectionStatus} />;
  return <PhoneEvidence sport={sport} state={state} connectionStatus={connectionStatus} />;
}
