import { kabaddiRulesLine } from '../../../utils/kabaddiRules';
import { useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { teamColourVars, deriveTeamColours } from '../../../lib/teamColour';
import { sportIdentityVars } from '../../../lib/sportIdentity';
import {
  clockText, halfStory, liveNow, playerLabel, plural, raidStory,
} from '../../../utils/kabaddiLiveModel';
import { HandUnderline, SportBadge } from '../kit/KitParts';
import ShareScoreCardButton from '../components/ShareScoreCardButton';
import { kabaddiBreakdownChips } from '../kit/finishModel';
import { KabaddiTeams } from './BroadcastTeams';
import LiveStatusPill from './LiveStatusPill';
import KabaddiCourt, { useCourtStage } from './KabaddiCourt';
import KabaddiProgress from './KabaddiProgress';
import KabaddiRaids from './KabaddiRaids';
import {
  atMinute, halfName, isEnded, isMoment, joinNames, outcomeWords, playersOut, scorerOf, sideKey, turningPoints,
} from './kabaddiView';
import '../kit/kit.css';
import '../kit/live.css';
import './kabaddiWatch.css';

// The read-only court, scoreboard and raid history share the scorer's rules and journal.

function resultOf(live) {
  if (live.resultType === 'abandoned') return { winner: null, line: 'Abandoned \u00b7 no result', margin: 0 };
  if (!isEnded(live.phase)) return null;
  const [a, b] = live.totals;
  if (a === b) return { winner: null, line: 'Draw', margin: 0 };
  const winner = a > b ? 0 : 1;
  return { winner, line: `${live.names[winner]} win by ${Math.abs(a - b)}`, margin: Math.abs(a - b) };
}

/* ------------------------------------------------------------------ top: header, score strip */

function Header({ live, options, connectionStatus = 'online' }) {
  // A dropped connection outranks Live/Paused, as on TV (#317); a terminal Final/No result stays.
  const connectionWord = connectionStatus === 'offline' ? 'Offline' : connectionStatus === 'reconnecting' ? 'Reconnecting' : null;
  const status = live.resultType === 'abandoned' ? 'No result' : isEnded(live.phase) ? 'Final' : connectionWord ?? (live.phase === 'halfTime' || live.phase === 'paused' ? 'Paused' : 'Live');
  return (
    <header className="kw-top">
      <SportBadge sportId="kabaddi" />
      <div className="kw-top-t">
        <h1>Kabaddi</h1>
        <p>{kabaddiRulesLine(live.rules)}</p>
      </div>
      <LiveStatusPill status={status} />
      {options}
    </header>
  );
}
Header.propTypes = { live: PropTypes.object.isRequired, options: PropTypes.node, connectionStatus: PropTypes.oneOf(['online', 'reconnecting', 'offline']) };

function ScoreStrip({ live, result, roster, outs }) {
  const mid = result ? [result.line === 'Abandoned \u00b7 no result' ? 'No result' : 'Full time', 'FT'] : live.phase === 'halfTime' ? ['Half time', 'HT'] : [live.rules.end.kind === 'target' ? `First to ${live.rules.end.points}` : live.rules.end.kind === 'raids' ? `${live.rules.end.raidsPerTeam} raids each` : halfName(live.half), live.halfLeftMs === null ? `Raid ${live.nextRaidNumber}` : clockText(live.halfLeftMs)];
  const spoken = `${live.names[0]} ${live.totals[0]}, ${live.names[1]} ${live.totals[1]}. ${result ? result.line : mid[0]}.`;
  return (
    <>
      <p className="sr-only" aria-live="polite" aria-atomic="true">{spoken}</p>
      <KabaddiTeams live={live} result={result} />
      <p className="watch-note kw-period">{mid.join(' · ')}{live.raid && !result ? ` · Raid ${live.raid.number}` : ''}</p>
      {!result && live.rules.strategy === 'rectangularOuts' && (
        <div className="kw-next-row" aria-label="On the mat">
          {[0, 1].map((team) => {
            const order = live.sittingOrder[team].map((slot) => playerLabel(roster, slot));
            return (
              <div key={team} className={`kw-side kw-side-${sideKey(team)}`} aria-label={`${live.names[team]}: ${live.mat[team]} of ${live.rules.initialPlayers} on the mat`}>
                {outs[team].length ? (
                  <span className={`kw-out kw-out-${sideKey(team)}`} role="status"><b>{joinNames(outs[team])}</b> off the court</span>
                ) : (
                  <span className="kw-next">
                    {order.length ? <>Next in: <b>{order[0]}</b>{order.length > 1 && <> +{order.length - 1}</>}</> : `All ${live.rules.initialPlayers} on the mat`}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
ScoreStrip.propTypes = {
  live: PropTypes.object.isRequired, result: PropTypes.object, roster: PropTypes.array, outs: PropTypes.array.isRequired,
};

/* ------------------------------------------------------------------ live tab: last raid */

function leadLine(e, teamNames) {
  const after = e.score[0] - e.score[1];
  const before = e.scoreBefore[0] - e.scoreBefore[1];
  if (after === 0) return 'All square';
  const leader = after > 0 ? 0 : 1;
  if (Math.sign(before) !== Math.sign(after)) return `${teamNames[leader]} take the lead`;
  return `${teamNames[leader]} lead ${Math.abs(after) < Math.abs(before) ? 'cut' : 'up'} to ${Math.abs(after)}`;
}

/** One compact card: the raid in words, who, what it did to the score. A moment gets the hand-drawn title. */
function RaidSummary({ e, names, roster, halfMs, hand }) {
  const out = playersOut(e, roster);
  const raiderOut = ['tackled', 'selfOut', 'doOrDieFailure'].includes(e.outcome);
  const scorer = scorerOf(e);
  const title = hand && e.allOut !== null && !e.superTackle ? 'All out' : outcomeWords(e, names);
  return (
    <div className="kw-sum">
      <div className="kw-sum-main">
        <h3 className={`kw-sum-title kw-ul-${sideKey(e.allOut !== null ? 1 - e.allOut : e.superTackle ? 1 - e.team : e.team)}`}>
          <i className={`kit-live-team-dot kw-dot-${sideKey(e.team)}`} aria-hidden="true" />
          {hand ? <HandUnderline>{title}</HandUnderline> : title}
        </h3>
        <p>Raider: <b>{playerLabel(roster, e.raiderSlot) || 'not named'}</b>{raiderOut ? <> · <b>out</b></> : out.length > 0 && <> · Out: <b>{joinNames(out)}</b></>}</p>
        <p className="kw-sum-lead">{leadLine(e, names)}</p>
      </div>
      <div className="kw-sum-r">
        <b>{e.score[0]}–{e.score[1]}</b>
        {scorer !== null && <small className={`kw-pill kw-pill-${sideKey(scorer)}`}>+{e.points[scorer]}</small>}
      </div>
      <span className="kw-chip">{atMinute(e, halfMs)}</span>
    </div>
  );
}
RaidSummary.propTypes = {
  e: PropTypes.object.isRequired, names: PropTypes.array.isRequired, roster: PropTypes.array, halfMs: PropTypes.number.isRequired, hand: PropTypes.bool,
};

function LastRaid({ entry, names, roster, halfMs, total, onAll }) {
  if (!entry) return null;
  return (
    <section className="kw-card kw-last" aria-label="Last raid">
      <div className="kw-card-head">
        <h2>Last raid</h2>
        <button type="button" className="kw-all" onClick={onAll}>All {total} raids</button>
      </div>
      <RaidSummary e={entry} names={names} roster={roster} halfMs={halfMs} hand={isMoment(entry)} />
    </section>
  );
}
LastRaid.propTypes = {
  entry: PropTypes.object, names: PropTypes.array.isRequired, roster: PropTypes.array, halfMs: PropTypes.number.isRequired,
  total: PropTypes.number.isRequired, onAll: PropTypes.func.isRequired,
};

/* ------------------------------------------------------------------ full time */

function Result({ result, live, match, story, names, roster, halfMs }) {
  const halves = halfStory(match);
  const turns = turningPoints(story);
  const winnerSide = result.winner === 0 ? 'team1' : result.winner === 1 ? 'team2' : null;
  const isDraw = result.winner === null && result.line === 'Draw';
  const [score1, score2] = live.totals;
  const model = {
    outcome: winnerSide ? 'win' : 'draw',
    winnerSide,
    headline: winnerSide ? names[winnerSide === 'team1' ? 0 : 1] : result.line,
    detail: winnerSide ? `Won by ${plural(result.margin, 'point')}` : null,
    team1: { name: names[0], score: String(score1), unit: null },
    team2: { name: names[1], score: String(score2), unit: null },
    chips: kabaddiBreakdownChips({ state: match.state }, score1, score2),
    ariaSummary: `${names[0]} ${score1}, ${names[1]} ${score2}. ${result.line}.`,
  };
  const colours = match.state.teams.map((team) => team.colours);
  return (
    <>
      <section className="kw-card kw-result" aria-label="Result">
        <h2>
          {result.winner !== null && <i className={`kit-live-team-dot kw-dot-${sideKey(result.winner)}`} aria-hidden="true" />}
          {result.line}
        </h2>
        <p>{live.resultType === 'abandoned' ? 'Score' : 'Final'} {live.totals[0]}–{live.totals[1]} · {story.length} raids</p>
        <div className="kw-result-halves">
          {halves.map((h) => (
            <span key={h.half}><small>{halfName(h.half)}</small><b>{h.points[0]}–{h.points[1]}</b></span>
          ))}
        </div>
        {(winnerSide || isDraw) && (
          <ShareScoreCardButton card={{
            model, sportId: 'kabaddi', sportName: 'Kabaddi',
            team1Colour: colours[0]?.core, team2Colour: colours[1]?.core,
          }} />
        )}
      </section>
      {turns.length > 0 && (
        <section aria-label="Turning points">
          <div className="kit-sec"><h2>Turning points</h2></div>
          <ol className="kw-turns">
            {turns.map((e) => (
              <li key={e.id} className="kw-card"><RaidSummary e={e} names={names} roster={roster} halfMs={halfMs} hand /></li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}
Result.propTypes = {
  result: PropTypes.object.isRequired, live: PropTypes.object.isRequired, match: PropTypes.object.isRequired,
  story: PropTypes.array.isRequired, names: PropTypes.array.isRequired, roster: PropTypes.array, halfMs: PropTypes.number.isRequired,
};

/* ------------------------------------------------------------------ page */

/**
 * `showOut` puts the "off the court" moment under the card of whoever just lost players. `courtStage`
 * pins the court to a moment ('idle' | 'raid' | 'result'); a real page leaves it unset and the court
 * follows the raids as they arrive.
 */
export default function KabaddiWatch({ match, now, roster, options, navigation, connection, connectionStatus = 'online', initialTab = 'live', showOut = false, courtStage }) {
  const [tab, setTab] = useState(initialTab);
  const vars = useMemo(() => {
    const [A, B] = match.state.teams.map((t) => t.colours);
    return { ...teamColourVars(A?.core ? { A, B } : deriveTeamColours()), ...sportIdentityVars('kabaddi') };
  }, [match]);
  const live = liveNow(match, now);
  const story = raidStory(match);
  const result = resultOf(live);
  const names = live.names;
  const last = story.at(-1);
  const halfMs = match.state.rules.end.kind === 'timed' ? match.state.rules.end.halfMs : 0;
  const stage = useCourtStage(live, last, courtStage);
  const tabs = [['live', result ? 'Result' : 'Live'], ['raids', 'Raids'], ['stats', 'Stats']];
  const current = tabs.some(([id]) => id === tab) ? tab : 'live';
  const outs = [0, 1].map((t) => (showOut && last && !result && !live.raid && last.allOut !== t
    ? last.lostSlots[t].map((slot) => playerLabel(roster, slot)) : []));

  let body;
  if (current === 'raids') {
    body = <KabaddiRaids match={match} story={story} names={names} roster={roster} halfMs={halfMs} />;
  } else if (current === 'stats') {
    body = <KabaddiProgress match={match} story={story} live={live} halfMs={halfMs} />;
  } else if (result) {
    body = <Result result={result} live={live} match={match} story={story} names={names} roster={roster} halfMs={halfMs} />;
  } else {
    body = (
      <>
        <KabaddiCourt live={live} last={last} roster={roster} stage={stage} story={story} />
        <LastRaid entry={last} names={names} roster={roster} halfMs={halfMs} total={story.length} onAll={() => setTab('raids')} />
      </>
    );
  }

  return (
    <div className="kit-screen kw" style={vars}>
      <div className="watch-pinned watch-wash kw-pinned">
        {navigation}
        {connection}
        <Header live={live} options={options} connectionStatus={connectionStatus} />
        <ScoreStrip live={live} result={result} roster={roster} outs={outs} />
      </div>
      <div className="kit-seg kw-tabs watch-tabs" role="tablist" aria-label="Match views" style={{ '--kit-seg-cols': tabs.length }}>
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={current === id} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      <main className="kw-body">{body}</main>
    </div>
  );
}

KabaddiWatch.propTypes = {
  match: PropTypes.object.isRequired,
  now: PropTypes.number.isRequired,
  options: PropTypes.node,
  navigation: PropTypes.node,
  connection: PropTypes.node,
  connectionStatus: PropTypes.oneOf(['online', 'reconnecting', 'offline']),
  roster: PropTypes.array,
  initialTab: PropTypes.oneOf(['live', 'raids', 'stats']),
  showOut: PropTypes.bool,
  courtStage: PropTypes.oneOf(['idle', 'raid', 'result']),
};
