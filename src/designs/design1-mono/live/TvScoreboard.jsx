import PropTypes from 'prop-types';
import { QRCodeSVG } from 'qrcode.react';
import { sportIdentityVars } from '../../../lib/sportIdentity';
import BroadcastTeams, { KabaddiTeams } from './BroadcastTeams';
import { watchUrl } from '../../../lib/live/watchUrl';
import { clockRemaining, formatPeriodClock } from '../../../utils/goalsPeriods';
import { clockText, liveNow } from '../../../utils/kabaddiLiveModel';
import { ABANDONED_LABEL, isAbandoned } from '../../../utils/matchOutcome';
import { getSportById } from '../../../models/sportRegistry';
import { BrandMark, SportBadge } from '../kit/KitParts';
import { liveStatus } from './liveStatus';
import { isEnded } from './kabaddiView';
import './tvScoreboard.css';

function statusLabel(snapshot, kabaddi, now) {
  if (isAbandoned(snapshot)) return ABANDONED_LABEL;
  if (snapshot.status === 'final' || isEnded(kabaddi?.phase)) return 'Final';
  if (kabaddi?.phase === 'halfTime') return 'Half time';
  if (snapshot.status === 'paused' || kabaddi?.phase === 'paused') return 'Paused';
  const clock = snapshot.periodClock;
  if (clock) return clock.phase === 'playing' && clock.startedAt != null ? 'Live' : 'Paused';
  return kabaddi ? 'Live' : liveStatus(snapshot.lastEventAt, now);
}

function matchDetail(snapshot, kabaddi, now) {
  if (kabaddi) {
    const { end } = kabaddi.rules;
    const detail = [end.kind === 'target' ? `First to ${end.points}` :
      end.kind === 'raids' ? `${end.raidsPerTeam} raids each` : `Half ${kabaddi.half}`];
    if (kabaddi.halfLeftMs != null) detail.push(clockText(kabaddi.halfLeftMs));
    if (kabaddi.inPlay && snapshot.status !== 'final') {
      const action = kabaddi.raid ? 'raiding' : 'to raid';
      detail.push(`Raid ${kabaddi.nextRaidNumber} · ${kabaddi.names[kabaddi.raider]} ${action}`);
    }
    return detail.join(' · ');
  }
  const { periodClock: clock, periodLabel, currentUnit } = snapshot;
  if (clock) {
    const time = snapshot.status === 'final'
      ? `${formatPeriodClock(clock.playedSeconds ?? clock.elapsed)} played`
      : formatPeriodClock(clockRemaining(clock, now));
    return [periodLabel, time].filter(Boolean).join(' · ');
  }
  if (snapshot.sport === 'tennis') return [`Set ${currentUnit}`, periodLabel].filter(Boolean).join(' · ');
  return periodLabel;
}

export default function TvScoreboard({ snapshot, meta, match, now, token, onExit, connectionStatus }) {
  const sport = getSportById(snapshot.sport);
  const kabaddi = match ? liveNow(match, now) : null;
  const mobileUrl = watchUrl(token);
  const status = statusLabel(snapshot, kabaddi, now);
  return (
    <main className="tv-board watch-wash" aria-label="TV scoreboard" style={sportIdentityVars(snapshot.sport)}>
      <header className="tv-header">
        <div className="tv-identity"><SportBadge sportId={snapshot.sport} />
          <div><span className="tv-brand"><BrandMark size={18} /> Score Easy</span><h1>{sport.name}</h1></div>
        </div>
        <div className="tv-controls">
          <span className="tv-status" data-live={status === 'Live' && connectionStatus === 'online'}>{connectionStatus === 'online' ? status : connectionStatus}</span>
          <button type="button" className="se-ctl tv-exit" onClick={onExit}>Exit TV view</button>
        </div>
      </header>
      {kabaddi ? <KabaddiTeams live={kabaddi} meta={meta} /> : <BroadcastTeams snapshot={snapshot} meta={meta} />}
      <footer className="tv-footer">
        <div className="tv-context"><p>{snapshot.sport === 'cricket' ? `Innings ${snapshot.currentUnit}` : matchDetail(snapshot, kabaddi, now)}</p></div>
        <a className="tv-qr" href={mobileUrl} aria-label="Scan to follow live">
          <QRCodeSVG value={mobileUrl} size={192} marginSize={4} aria-hidden="true" />
          <span>Scan to follow live</span>
        </a>
      </footer>
    </main>
  );
}
TvScoreboard.propTypes = {
  snapshot: PropTypes.object.isRequired, meta: PropTypes.object, match: PropTypes.object,
  now: PropTypes.number.isRequired, token: PropTypes.string.isRequired, onExit: PropTypes.func.isRequired,
  connectionStatus: PropTypes.string.isRequired,
};
