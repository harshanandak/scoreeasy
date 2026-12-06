import PropTypes from 'prop-types';
import { sportIdentityVars } from '../../../lib/sportIdentity';
import BroadcastTeams, { KabaddiTeams } from './BroadcastTeams';
import { clockRemaining, formatPeriodClock } from '../../../utils/goalsPeriods';
import { clockText, liveNow } from '../../../utils/kabaddiLiveModel';
import { isAbandoned } from '../../../utils/matchOutcome';
import { getSportById } from '../../../models/sportRegistry';
import { BrandMark, SportBadge } from '../kit/KitParts';
import { liveStatus } from './liveStatus';
import { isEnded } from './kabaddiView';
import LiveStatusPill from './LiveStatusPill';
import './tvScoreboard.css';

function statusLabel(snapshot, kabaddi, now) {
  if (isAbandoned(snapshot)) return 'Abandoned';
  if (snapshot.status === 'final' || isEnded(kabaddi?.phase)) return 'Final';
  if (snapshot.status === 'paused' || kabaddi?.phase === 'paused' || kabaddi?.phase === 'halfTime') return 'Paused';
  const clock = snapshot.periodClock;
  if (clock) return clock.phase === 'playing' && clock.startedAt != null ? 'Live' : 'Paused';
  return kabaddi ? 'Live' : liveStatus(snapshot.lastEventAt, now);
}

function matchContext(snapshot, kabaddi, now, meta) {
  if (kabaddi) {
    const { end } = kabaddi.rules;
    const detail = [end.kind === 'target' ? `First to ${end.points}` :
      end.kind === 'raids' ? `${end.raidsPerTeam} raids each` : `Half ${kabaddi.half}`];
    if (kabaddi.halfLeftMs != null) detail.push(`${clockText(kabaddi.halfLeftMs)} left`);
    if (kabaddi.inPlay && snapshot.status !== 'final') {
      const action = kabaddi.raid ? 'raiding' : 'to raid';
      detail.push(`Raid ${kabaddi.nextRaidNumber} \u00b7 ${kabaddi.names[kabaddi.raider]} ${action}`);
    }
    return [detail.join(' \u00b7 ')];
  }
  if (snapshot.sport === 'cricket') {
    const names = [meta?.teamA?.name, meta?.teamB?.name].filter(Boolean).join(' v ');
    return [[`Innings ${snapshot.currentUnit}`, names].filter(Boolean).join(' \u00b7 ')];
  }
  const { periodClock: clock, periodLabel, currentUnit } = snapshot;
  if (clock) {
    const time = snapshot.status === 'final'
      ? `${formatPeriodClock(clock.playedSeconds ?? clock.elapsed)} played`
      : formatPeriodClock(clockRemaining(clock, now));
    return [[periodLabel, time].filter(Boolean).join(' \u00b7 ')];
  }
  if (snapshot.sport === 'tennis') return [[`Set ${currentUnit}`, periodLabel].filter(Boolean).join(' \u00b7 ')];
  if (getSportById(snapshot.sport)?.engine === 'sets') {
    const unit = ['badminton', 'tabletennis'].includes(snapshot.sport) ? 'Game' : 'Set';
    const first = [periodLabel || `${unit} ${currentUnit}`, `${unit}s ${snapshot.setsA}\u2013${snapshot.setsB}`].filter(Boolean).join(' \u00b7 ');
    const history = (snapshot.setScores || []).map((set, index) => `${unit} ${index + 1} ${set.a}\u2013${set.b}`).join(' \u00b7 ');
    return [first, history].filter(Boolean);
  }
  return [periodLabel].filter(Boolean);
}

export default function TvScoreboard({ snapshot, meta, match, now, options, connectionStatus }) {
  const sport = getSportById(snapshot.sport);
  const kabaddi = match ? liveNow(match, now) : null;
  const status = connectionStatus === 'offline' ? 'Offline' : connectionStatus === 'reconnecting' ? 'Reconnecting' : statusLabel(snapshot, kabaddi, now);
  return (
    <main className="tv-board watch-wash" aria-label="TV scoreboard" style={sportIdentityVars(snapshot.sport)}>
      <header className="tv-header">
        <div className="tv-identity"><SportBadge sportId={snapshot.sport} />
          <div><span className="tv-brand"><BrandMark size={18} /> Score Easy</span><h1>{sport.name}</h1>{isAbandoned(snapshot) && <p className="tv-subline">No result</p>}</div>
        </div>
        <div className="tv-controls">
          <LiveStatusPill status={status} className="tv-status" />
          {options}
        </div>
      </header>
      {kabaddi ? <KabaddiTeams live={kabaddi} meta={meta} /> : <BroadcastTeams snapshot={snapshot} meta={meta} />}
      <footer className="tv-footer">
        <div className="tv-context">{matchContext(snapshot, kabaddi, now, meta).map((line) => <p key={line}>{line}</p>)}</div>
      </footer>
    </main>
  );
}
TvScoreboard.propTypes = {
  snapshot: PropTypes.object.isRequired, meta: PropTypes.object, match: PropTypes.object,
  now: PropTypes.number.isRequired, options: PropTypes.node.isRequired,
  connectionStatus: PropTypes.string.isRequired,
};
