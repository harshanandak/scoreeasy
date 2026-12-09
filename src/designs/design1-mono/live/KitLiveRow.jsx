import { Fragment, useMemo } from 'react';
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import { getSportById } from '../../../models/sportRegistry';
import { deriveTeamColours, teamColourVars } from '../../../lib/teamColour';
import { SportBadge } from '../kit/KitParts';
import LiveStatusPill from './LiveStatusPill';
import { liveStatus, updateAge } from './liveStatus';

const UNIT_WORD = { badminton: 'game', tabletennis: 'game' };
const finite = (value) => typeof value === 'number' && Number.isFinite(value);

export function unitWord(sport) {
  return UNIT_WORD[sport] || 'set';
}

export function unitCountLabel(sport, count) {
  const word = unitWord(sport);
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

function hasUnitScore(item) {
  return item.scorecardKind === 'volleyball' || item.scorecardKind === 'tennis';
}

function TeamLine({ item, side }) {
  const team = item[`team${side}`];
  const points = item[`points${side}`];
  const units = item[`sets${side}`];
  const showUnits = hasUnitScore(item) && finite(units);
  const unitLabel = showUnits ? unitCountLabel(item.sport, units) : null;
  return (
    <div className="kit-live-team">
      <span className="kit-live-team-dot" aria-hidden="true" style={{ backgroundColor: `var(--team-${side.toLowerCase()}-core)` }} />
      <span className="kit-live-name">{team?.name}</span>
      <span className="kit-live-score">
        {showUnits && <span className="kit-live-sets" aria-label={unitLabel}>{units}<small>{unitWord(item.sport)}{units === 1 ? '' : 's'}</small></span>}
        {finite(points) && <span>{points}</span>}
      </span>
    </div>
  );
}

function teamScoreLabel(item, side) {
  const name = item[`team${side}`]?.name;
  const points = item[`points${side}`];
  const units = item[`sets${side}`];
  const parts = [name];
  if (hasUnitScore(item) && finite(units)) parts.push(unitCountLabel(item.sport, units));
  if (finite(points)) parts.push(String(points));
  return parts.filter(Boolean).join(' ');
}

TeamLine.propTypes = { item: PropTypes.object.isRequired, side: PropTypes.oneOf(['A', 'B']).isRequired };

export default function KitLiveRow({ item, now }) {
  const colours = useMemo(
    () => deriveTeamColours(item.teamA?.color, item.teamB?.color),
    [item.teamA?.color, item.teamB?.color],
  );
  const hasTime = finite(item.lastEventAt) && finite(now);
  const status = hasTime ? liveStatus(item.lastEventAt, now) : null;
  const age = hasTime ? updateAge(item.lastEventAt, now) : null;
  const sportName = getSportById(item.sport)?.name;
  const detail = [sportName, item.periodLabel, age].filter(Boolean);
  const names = [item.teamA?.name, item.teamB?.name].filter(Boolean);
  const matchName = names.length === 2 ? `${names[0]} versus ${names[1]}` : names[0] || 'match';
  // The link's aria-label replaces its contents for screen readers, so the score that is
  // visible on screen is spelled out here too — sets and points included.
  const scoreLabel = ['A', 'B'].map((side) => teamScoreLabel(item, side)).filter(Boolean).join(', ');
  const accessibleName = scoreLabel ? `Watch live: ${matchName}, ${scoreLabel}` : `Watch live: ${matchName}`;
  return (
    <Link className="kit-live-row" to={`/live/${item.token}`} style={teamColourVars(colours)} aria-label={accessibleName}>
      <SportBadge sportId={item.sport} />
      <div className="kit-live-teams">
        {['A', 'B'].map((side) => <TeamLine key={side} item={item} side={side} />)}
      </div>
      {(status || detail.length > 0) && (
        <div className="kit-live-meta">
          {status && <LiveStatusPill status={status} />}
          {detail.length > 0 && (
            <span className="kit-live-detail">
              {detail.map((part, index) => (
                <Fragment key={`${index}-${part}`}>
                  {index > 0 && <> · </>}
                  <span>{part}</span>
                </Fragment>
              ))}
            </span>
          )}
        </div>
      )}
    </Link>
  );
}
KitLiveRow.propTypes = {
  item: PropTypes.shape({
    token: PropTypes.string.isRequired,
    sport: PropTypes.string,
    scorecardKind: PropTypes.string,
    pointsA: PropTypes.number,
    pointsB: PropTypes.number,
    setsA: PropTypes.number,
    setsB: PropTypes.number,
    periodLabel: PropTypes.string,
    lastEventAt: PropTypes.number,
    teamA: PropTypes.shape({ name: PropTypes.string, color: PropTypes.string }),
    teamB: PropTypes.shape({ name: PropTypes.string, color: PropTypes.string }),
  }).isRequired,
  now: PropTypes.number.isRequired,
};
