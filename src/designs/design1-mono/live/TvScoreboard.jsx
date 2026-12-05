import { useMemo } from 'react';
import PropTypes from 'prop-types';
import { QRCodeSVG } from 'qrcode.react';
import { deriveTeamColours, colourVars } from '../../../lib/teamColour';
import { watchUrl } from '../../../lib/live/watchUrl';
import { clockRemaining, formatPeriodClock } from '../../../utils/goalsPeriods';
import { clockText, liveNow } from '../../../utils/kabaddiLiveModel';
import { ABANDONED_LABEL, isAbandoned } from '../../../utils/matchOutcome';
import { getSportById } from '../../../models/sportRegistry';
import { BrandMark } from '../kit/KitParts';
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
    const detail = [`Half ${kabaddi.half}`];
    if (kabaddi.halfLeftMs != null) detail.push(clockText(kabaddi.halfLeftMs));
    if (kabaddi.inPlay && snapshot.status !== 'final') {
      const action = kabaddi.raid ? 'raiding' : 'to raid';
      detail.push(`Raid ${kabaddi.nextRaidNumber} · ${kabaddi.names[kabaddi.raider]} ${action}`);
      if (kabaddi.raid?.leftMs != null) detail.push(`${Math.ceil(kabaddi.raid.leftMs / 1000)}s`);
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
  if (snapshot.sport === 'cricket') return [`Innings ${currentUnit}`, periodLabel].filter(Boolean).join(' · ');
  if (snapshot.sport === 'tennis') return [`Set ${currentUnit}`, periodLabel].filter(Boolean).join(' · ');
  return periodLabel;
}

export default function TvScoreboard({ snapshot, meta, match, now, token, onExit, connectionStatus }) {
  const colorA = meta?.teamA?.color;
  const colorB = meta?.teamB?.color;
  const colours = useMemo(() => deriveTeamColours(colorA, colorB), [colorA, colorB]);
  const sport = getSportById(snapshot.sport);
  const kabaddi = match ? liveNow(match, now) : null;
  const mobileUrl = watchUrl(token);
  const unit = ['badminton', 'tabletennis'].includes(snapshot.sport) ? 'game' : 'set';
  const status = statusLabel(snapshot, kabaddi, now);
  return (
    <main className="tv-board" aria-label="TV scoreboard">
      <header className="tv-header">
        <span className="tv-brand"><BrandMark /> Score Easy</span>
        <h1>{sport.name}</h1>
        <button type="button" className="tv-exit" onClick={onExit}>Exit TV view</button>
      </header>
      <div className="tv-teams" aria-live="polite" aria-atomic="true">
        {['A', 'B'].map((side, index) => {
          const name = meta?.[`team${side}`]?.name || `Team ${side}`;
          const won = snapshot[`sets${side}`];
          return <section key={side} className="tv-team" aria-label={name} style={colourVars(colours[side], '--tv-team')}>
            <h2>{name}</h2>
            <strong>{snapshot[`points${side}`]}</strong>
            <div className="tv-team-detail">
              {snapshot.sport === 'tennis' && <span>Games</span>}
              {sport.engine === 'sets' && <span>{won} {unit}{won === 1 ? '' : 's'} won</span>}
              {snapshot.servingTeam === side && snapshot.status !== 'final' && <span>Serving</span>}
              {kabaddi && <span>{kabaddi.mat[index]} on mat</span>}
            </div>
          </section>;
        })}
      </div>
      <footer className="tv-footer">
        <div className="tv-context">
          <span className="tv-status" data-live={status === 'Live' && connectionStatus === 'online'}>{connectionStatus === 'online' ? status : connectionStatus}</span>
          <p>{matchDetail(snapshot, kabaddi, now)}</p>
        </div>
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
