import PropTypes from 'prop-types';

/**
 * The working target behind every Finish "Scorecard / Full scorecard / Match details" button:
 * a sheet body rendered only from the persisted FinishModel (plus the header meta line and the
 * saved date/venue). Anything without persisted detail never gets the button, so this never
 * renders an empty state.
 */
export function finishHasDetails(model) {
  if (!model) return false;
  if (Array.isArray(model.chips) && model.chips.length > 0) return true;
  return Boolean(model.team1?.unit || model.team2?.unit);
}

export default function KitFinishDetails({ model, metaLine, date, venue }) {
  const played = date ? new Date(date) : null;
  const dateLabel = played && Number.isFinite(played.getTime())
    ? played.toLocaleDateString(undefined, { dateStyle: 'medium' })
    : null;
  const meta = [metaLine, dateLabel, venue].filter(Boolean).join(' · ');
  return (
    <div className="kit-fin-details">
      {meta && <p className="kit-fin-details-meta">{meta}</p>}
      <dl className="kit-fin-details-teams">
        {[model.team1, model.team2].map((team, index) => (
          <div key={index === 0 ? 'team1' : 'team2'}>
            <dt>{team.name}</dt>
            <dd>{team.score}{team.unit ? ` ${team.unit}` : ''}</dd>
          </div>
        ))}
      </dl>
      {model.detail && <p className="kit-fin-details-result">{model.detail}</p>}
      {Array.isArray(model.chips) && model.chips.length > 0 && (
        <ul className="kit-fin-details-chips">
          {model.chips.map((chip) => (
            <li key={chip.key}>
              <span>{chip.label}</span> <b>{chip.score}</b>
            </li>
          ))}
        </ul>
      )}
      <p className="sr-only" role="status">{model.ariaSummary}</p>
    </div>
  );
}

KitFinishDetails.propTypes = {
  model: PropTypes.shape({
    detail: PropTypes.string,
    team1: PropTypes.shape({ name: PropTypes.string, score: PropTypes.string, unit: PropTypes.string }).isRequired,
    team2: PropTypes.shape({ name: PropTypes.string, score: PropTypes.string, unit: PropTypes.string }).isRequired,
    chips: PropTypes.arrayOf(PropTypes.shape({
      key: PropTypes.string, label: PropTypes.string, score: PropTypes.string,
    })).isRequired,
    ariaSummary: PropTypes.string,
  }).isRequired,
  metaLine: PropTypes.string,
  date: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  venue: PropTypes.string,
};
