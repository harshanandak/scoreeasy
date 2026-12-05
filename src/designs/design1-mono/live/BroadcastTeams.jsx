import { useMemo } from 'react';
import PropTypes from 'prop-types';
import { deriveTeamColours, teamColourVars } from '../../../lib/teamColour';
import { getSportById } from '../../../models/sportRegistry';
import { isEnded } from './kabaddiView';
import './broadcastTeams.css';

function useBroadcastColours(meta) {
  const a = meta?.teamA?.color;
  const b = meta?.teamB?.color;
  return useMemo(() => teamColourVars(deriveTeamColours(a, b)), [a, b]);
}

// Older public snapshots carry a single scorer-written innings line. Only
// associate it with a colour when exactly one published team name matches.
function CricketScore({ snapshot, names }) {
  const line = snapshot.periodLabel ?? '';
  const innings = /^(.*) (\d+\/\d+) \(([^)]+)\)(?: · (Target \d+))?$/.exec(line);
  const batting = innings && ['A', 'B'].filter(side =>
    [names[side], names[side].slice(0, 18), names[side].slice(0, 20)].includes(innings[1]));
  return <div className="broadcast-cricket">
    {line && <div className="broadcast-innings" data-side={batting?.length === 1 ? batting[0] : undefined}>
      {innings ? <>
        <h2>{innings[1]}</h2><strong>{innings[2]}</strong>
        <div className="broadcast-innings-meta"><span>{/^\d+(\.\d+)?$/.test(innings[3]) ? `${innings[3]} ov` : innings[3]}</span>
          {innings[4] && <span>{innings[4]}</span>}</div>
      </> : <h2>{line}</h2>}
    </div>}
    <div className="broadcast-facts" aria-label="Team totals">
      {['A', 'B'].map(side => <section key={side} aria-label={names[side]} data-side={side}>
        <h2>{names[side]}</h2><div><strong>{snapshot[`points${side}`]}</strong> runs</div>
      </section>)}
    </div>
  </div>;
}
CricketScore.propTypes = { snapshot: PropTypes.object.isRequired, names: PropTypes.object.isRequired };

export default function BroadcastTeams({ snapshot, meta }) {
  const colours = useBroadcastColours(meta);
  const names = { A: meta?.teamA?.name || 'Team A', B: meta?.teamB?.name || 'Team B' };
  const sets = getSportById(snapshot.sport)?.engine === 'sets';
  const unit = ['badminton', 'tabletennis'].includes(snapshot.sport) ? 'game' : 'set';
  if (snapshot.sport === 'cricket') return <div className="broadcast-cricket-wrap" style={colours}><CricketScore snapshot={snapshot} names={names} /></div>;
  return <div className="broadcast-teams" style={colours}>
    {['A', 'B'].map(side => {
      const won = snapshot[`sets${side}`];
      const serving = snapshot.servingTeam === side && snapshot.status !== 'final';
      return <section key={side} data-side={side} className="broadcast-team" aria-label={names[side]}>
        {serving && <i className="broadcast-mark" aria-hidden="true" />}
        <h2>{names[side]}</h2><strong>{snapshot[`points${side}`]}</strong>
        {(sets || serving) && <div className="broadcast-detail">
          {snapshot.sport === 'tennis' && <span>Games</span>}
          {sets && <span>{won} {unit}{won === 1 ? '' : 's'} won</span>}
          {serving && <span className="broadcast-serve">Serving</span>}
        </div>}
      </section>;
    })}
  </div>;
}
BroadcastTeams.propTypes = { snapshot: PropTypes.object.isRequired, meta: PropTypes.object };

export function KabaddiTeams({ live, meta, result }) {
  const colours = useBroadcastColours(meta);
  const timedRaid = live.raid?.leftMs != null;
  const progress = timedRaid ? Math.min(1, Math.max(0, live.raid.leftMs / live.raid.durationMs)) : 1;
  const ended = result || isEnded(live.phase);
  const timer = ended ? 'FT' : live.phase === 'halfTime' ? 'HT' : timedRaid ? Math.ceil(live.raid.leftMs / 1000) : '—';
  return <div className="broadcast-teams broadcast-mat" style={meta ? colours : undefined} aria-label="Score" role="region">
    {live.names.map((name, i) => <section key={i} className="broadcast-team" data-side={i ? 'B' : 'A'} aria-label={name}>
      <h2>{name}</h2><strong>{live.totals[i]}</strong>
      {!ended && <div className="broadcast-squad">
        <span aria-hidden="true">{Array.from({ length: live.rules.initialPlayers }, (_, n) => <i key={n} data-on={n < live.mat[i]} />)}</span>
        <small>{live.mat[i]} on mat</small>
      </div>}
      {result?.winner === i && <span>Won</span>}
    </section>)}
    <div className="broadcast-raid" aria-label={timedRaid && !ended ? `Raid clock: ${timer} seconds` : 'Raid clock'}>
      <svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" />
        <circle cx="24" cy="24" r="21" pathLength="100" strokeDasharray={`${progress * 100} 100`} data-side={live.raider ? 'B' : 'A'} /></svg>
      <b>{timer}</b>
    </div>
  </div>;
}
KabaddiTeams.propTypes = { live: PropTypes.object.isRequired, meta: PropTypes.object, result: PropTypes.object };
