import { useMemo } from 'react';
import PropTypes from 'prop-types';
import { deriveTeamColours, teamColourVars } from '../../../lib/teamColour';
import { getSportById } from '../../../models/sportRegistry';
import { isEnded } from './kabaddiView';
import { cricketBroadcastModel } from './cricketBroadcastModel';
import '../scoring/cricketBoard.css';
import './broadcastTeams.css';

function useBroadcastColours(meta) {
  const a = meta?.teamA?.color;
  const b = meta?.teamB?.color;
  return useMemo(() => teamColourVars(deriveTeamColours(a, b)), [a, b]);
}

export function CricketHero({ model }) {
  if (!model.complete) return null;
  return (
    <section className="cricket-hero" aria-label="Batting innings">
      <div className="cricket-who">
        <p>
          {model.battingName && <span>{model.battingName} batting</span>}
          {model.innings !== null && <span> · Innings {model.innings}</span>}
        </p>
      </div>
      <div className="ck-hero-top">
        <div className="ck-hero-figure">
          <span className="ck-hero-score">
            {model.runs !== null && <span>{model.runs}</span>}
            {model.wickets !== null && <span className="wk">/{model.wickets}</span>}
          </span>
          {model.oversText && <span className="ck-hero-ov">{model.oversText}{model.totalOvers ? ` / ${model.totalOvers} ov` : ''}</span>}
        </div>
        {model.crr !== null && <span className="ck-hero-crr">CRR {model.crr.toFixed(2)}</span>}
      </div>
      {model.target !== null && (
        <div className="ck-hero-chase">
          {model.needed !== null && (
            <span>NEED <b className="need">{model.needed}</b>{model.ballsLeft !== null && <> OFF <b>{model.ballsLeft}</b></>}</span>
          )}
          {model.rrr !== null && <span>RRR <b>{model.rrr.toFixed(2)}</b></span>}
          <span className="ck-target">Target {model.target}</span>
        </div>
      )}
    </section>
  );
}
CricketHero.propTypes = { model: PropTypes.object.isRequired };

export function CricketFacts({ model }) {
  if (!model.complete || !model.oppositionSide) return null;
  return (
    <section className="cricket-facts" aria-label="Innings facts">
      <div className="cricket-opposition">
        <span>{model.oppositionName}</span>
        <span>
          <strong>{model.oppositionYetToBat ? 'Yet to bat' : model.oppositionRuns}</strong>
        </span>
      </div>
      {model.chasePercent !== null && (
        <div className="cricket-chasebar" aria-label="Chase progress">
          <div className="kw-rate-top"><span>Chase</span><b>{model.runs} / {model.target}</b></div>
          <span
            className="kw-rate-track"
            role="progressbar"
            aria-label="Chase progress"
            aria-valuemin={0}
            aria-valuemax={model.target}
            aria-valuenow={model.runs}
          >
            <span className={`kw-rate-fill kw-rate-fill-${model.battingSide?.toLowerCase() === 'b' ? 'b' : 'a'}`} style={{ width: `${model.chasePercent}%` }} />
          </span>
        </div>
      )}
    </section>
  );
}
CricketFacts.propTypes = { model: PropTypes.object.isRequired };


function CricketFallback({ snapshot, meta, colours }) {
  const names = { A: meta?.teamA?.name || 'Team A', B: meta?.teamB?.name || 'Team B' };
  return (
    <div className="cricket-board watch-cricket-board" style={colours}>
      <section className="cricket-facts" aria-label="Innings facts">
        {['A', 'B'].map((side) => (
          <div className="cricket-opposition" key={side}>
            <span>{names[side]}</span>
            <span><strong>{snapshot[`points${side}`]}</strong></span>
          </div>
        ))}
      </section>
    </div>
  );
}
CricketFallback.propTypes = { snapshot: PropTypes.object.isRequired, meta: PropTypes.object, colours: PropTypes.object.isRequired };

export function CricketBroadcast({ snapshot, meta, mode = 'full' }) {
  const colours = useBroadcastColours(meta);
  const model = cricketBroadcastModel(snapshot, meta);
  const batting = model.battingSide?.toLowerCase();
  if (!model.complete) {
    return mode === 'facts' ? null : <CricketFallback snapshot={snapshot} meta={meta} colours={colours} />;
  }
  const board = (children, key) => (
    <div key={key} className="cricket-board watch-cricket-board" data-batting={batting} style={colours}>
      {children}
    </div>
  );
  if (mode === 'hero') return board(<CricketHero model={model} />, 'hero');
  if (mode === 'facts') return board(<CricketFacts model={model} />, 'facts');
  return (
    <div className="broadcast-cricket-wrap tv-cricket" style={colours}>
      {board(<CricketHero model={model} />, 'hero')}
      {board(<CricketFacts model={model} />, 'facts')}
    </div>
  );
}
CricketBroadcast.propTypes = {
  snapshot: PropTypes.object.isRequired,
  meta: PropTypes.object,
  mode: PropTypes.oneOf(['full', 'hero', 'facts']),
};

export default function BroadcastTeams({ snapshot, meta, cricketMode = 'full' }) {
  const colours = useBroadcastColours(meta);
  const names = { A: meta?.teamA?.name || 'Team A', B: meta?.teamB?.name || 'Team B' };
  const sets = getSportById(snapshot.sport)?.engine === 'sets';
  const unit = ['badminton', 'tabletennis'].includes(snapshot.sport) ? 'game' : 'set';
  if (snapshot.sport === 'cricket') return <CricketBroadcast snapshot={snapshot} meta={meta} mode={cricketMode} />;
  return <div className="broadcast-teams" style={colours} role="group" aria-label="Score">
    {['A', 'B'].map(side => {
      const won = snapshot[`sets${side}`];
      const serving = snapshot.servingTeam === side && (snapshot.status === 'live' || snapshot.status === 'paused');
      const label = `${names[side]}${serving ? ', serving' : ''}`;
      return <section
        key={side}
        data-side={side}
        className={`broadcast-team${sets ? ' broadcast-team-fixed' : ''}`}
        aria-label={label}
      >
        {serving && <i className="broadcast-mark" aria-hidden="true" />}
        <h2>{names[side]}</h2><strong>{snapshot[`points${side}`]}</strong>
        {sets && <div className="broadcast-detail">
          {snapshot.sport === 'tennis' && <span>Games</span>}
          <span>{won} {unit}{won === 1 ? '' : 's'} won</span>
        </div>}
      </section>;
    })}
  </div>;
}
BroadcastTeams.propTypes = {
  snapshot: PropTypes.object.isRequired,
  meta: PropTypes.object,
  cricketMode: PropTypes.oneOf(['full', 'hero', 'facts']),
};

export function KabaddiTeams({ live, meta, result }) {
  const colours = useBroadcastColours(meta);
  const timedRaid = live.raid?.leftMs != null;
  const progress = timedRaid ? Math.min(1, Math.max(0, live.raid.leftMs / live.raid.durationMs)) : 1;
  const ended = result || isEnded(live.phase);
  const timer = ended ? 'FT' : live.phase === 'halfTime' ? 'HT' : timedRaid ? Math.ceil(live.raid.leftMs / 1000) : '\u2014';
  return <div className="broadcast-teams broadcast-mat" style={meta ? colours : undefined} aria-label="Score" role="region">
    {live.names.map((name, i) => {
      const matLabel = `${name}, ${live.mat[i]} of ${live.rules.initialPlayers} on the mat`;
      return <section key={i} className="broadcast-team" data-side={i ? 'B' : 'A'} aria-label={ended ? name : matLabel}>
        <h2>{name}</h2><strong>{live.totals[i]}</strong>
        {!ended && <div className="broadcast-squad">
          <span aria-hidden="true">{Array.from({ length: live.rules.initialPlayers }, (_, n) => <i key={n} data-on={n < live.mat[i]} />)}</span>
          <small aria-hidden="true">{live.mat[i]}</small>
        </div>}
        {result?.winner === i && <span>Won</span>}
      </section>;
    })}
    <div className="broadcast-raid" aria-label={timedRaid && !ended ? `Raid clock: ${timer} seconds` : 'Raid clock'}>
      <svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" />
        <circle cx="24" cy="24" r="21" pathLength="100" strokeDasharray={`${progress * 100} 100`} data-side={live.raider ? 'B' : 'A'} /></svg>
      <b>{timer}</b>
    </div>
  </div>;
}
KabaddiTeams.propTypes = { live: PropTypes.object.isRequired, meta: PropTypes.object, result: PropTypes.object };
