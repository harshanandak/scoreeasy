import PropTypes from 'prop-types';
import { useId, useState } from 'react';
import MonoSheet from '../components/MonoSheet.jsx';
import { CRICKET_RUN_VALUES } from '../../../utils/cricketRunControls';

// Finalized Kit Craft Cricket keypad (final-cricket.png), shared by every
// Cricket scorer: 3x2 big run tiles (4/6 boundary), Wicket + Extras actions,
// and an Extras sheet (Wide/No Ball/Bye/Leg-bye +1, plus runs like 5).
// Optional pending-extra mode renders the off-the-delivery follow-up inside
// the same .big5 section instead of the run grid.
const EXTRA_OPTIONS = {
  wide: { label: 'Wide +1', ariaLabel: 'Wide (+1)' },
  noBall: { label: 'No Ball +1', ariaLabel: 'No Ball (+1)' },
  bye: { label: 'Bye +1', ariaLabel: 'Bye (+1)' },
  legBye: { label: 'Leg-bye +1', ariaLabel: 'Leg-bye (+1)' },
};

const RUN_KEYS = [0, 1, 2, 3, 4, 6];

function defaultRunLabel(runs) {
  if (runs === 4) return 'Four runs';
  if (runs === 6) return 'Six runs';
  return `${runs} run${runs === 1 ? '' : 's'}`;
}

export default function CricketScoringPad({
  onRuns,
  onWicket,
  onExtra,
  freeHit = false,
  disabled = false,
  extras = ['wide', 'noBall', 'bye', 'legBye'],
  moreRuns = [5],
  runLabel = defaultRunLabel,
  pendingExtraLabel = null,
  onPendingExtraRuns = null,
  pendingDisabled = false,
  wicketHasPopup = false,
  wicketExpanded = undefined,
  extrasOpen: extrasOpenProp = undefined,
  onExtrasOpenChange = undefined,
}) {
  const [internalExtrasOpen, setInternalExtrasOpen] = useState(false);
  const extrasOpen = extrasOpenProp !== undefined ? extrasOpenProp : internalExtrasOpen;
  const setExtrasOpen = (open) => {
    if (onExtrasOpenChange) onExtrasOpenChange(open);
    if (extrasOpenProp === undefined) setInternalExtrasOpen(open);
  };
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const labelId = `cricket-score-label-${rawId}`;

  if (pendingExtraLabel && onPendingExtraRuns) {
    return (
      <section className="big5 cricket-aggregate-pad" aria-labelledby={labelId}>
        <div className="big5-caption">
          <h2 id={labelId}>Runs off the {pendingExtraLabel} (off the bat or byes)</h2>
          {freeHit && <span className="ck-freehit" data-testid="freehit-badge">FREE HIT</span>}
        </div>
        <div className="big5-grid" role="group" aria-label="Runs off the delivery">
          {CRICKET_RUN_VALUES.map((r) => (
            <button
              key={r}
              type="button"
              className={`big5-key${r === 4 || r === 6 ? ' ck-boundary' : ''}`}
              disabled={pendingDisabled}
              onClick={() => onPendingExtraRuns(r)}
              style={{ touchAction: 'manipulation' }}
            >
              {r === 0 ? 'None' : `+${r}`}
            </button>
          ))}
        </div>
      </section>
    );
  }

  return (
    <>
      <section className="big5 cricket-aggregate-pad" aria-labelledby={labelId}>
        <div className="big5-caption">
          <h2 id={labelId}>Score this ball</h2>
          {freeHit && <span className="ck-freehit" data-testid="freehit-badge">FREE HIT</span>}
        </div>
        <div className="big5-grid" role="group" aria-label="Runs">
          {RUN_KEYS.map((runs) => (
            <button
              key={runs}
              type="button"
              className={`big5-key${runs === 4 || runs === 6 ? ' ck-boundary' : ''}`}
              aria-label={runLabel(runs)}
              disabled={disabled}
              onClick={() => onRuns(runs)}
              style={{ touchAction: 'manipulation' }}
            >
              {runs}
            </button>
          ))}
        </div>
        <div className="ck-action-grid">
          <button
            type="button"
            className="se-ctl ck-wicket"
            aria-label="Wicket"
            aria-haspopup={wicketHasPopup ? 'dialog' : undefined}
            aria-expanded={wicketHasPopup ? Boolean(wicketExpanded) : undefined}
            disabled={disabled}
            onClick={onWicket}
            style={{ touchAction: 'manipulation' }}
          >
            {freeHit ? 'Run Out Only' : 'Wicket'}
          </button>
          <button
            type="button"
            className="se-ctl"
            aria-haspopup="dialog"
            aria-expanded={extrasOpen}
            disabled={disabled}
            onClick={() => setExtrasOpen(true)}
            style={{ touchAction: 'manipulation' }}
          >
            Extras
          </button>
        </div>
      </section>
      <MonoSheet open={extrasOpen} onClose={() => setExtrasOpen(false)} title="Extras">
        <div className="ck-extras-sheet">
          <div className="ck-action-grid" role="group" aria-label="Extras">
            {extras.map((key) => {
              const option = EXTRA_OPTIONS[key];
              if (!option) return null;
              return (
                <button
                  key={key}
                  type="button"
                  className="se-ctl"
                  aria-label={option.ariaLabel}
                  disabled={disabled}
                  onClick={() => { setExtrasOpen(false); onExtra(key); }}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          {moreRuns.length > 0 && (
            <div className="ck-action-grid" role="group" aria-label="Other runs">
              {moreRuns.map((runs) => (
                <button
                  key={runs}
                  type="button"
                  className="se-ctl"
                  aria-label={`${runs} runs`}
                  disabled={disabled}
                  onClick={() => { setExtrasOpen(false); onRuns(runs); }}
                >
                  {runs} runs
                </button>
              ))}
            </div>
          )}
        </div>
      </MonoSheet>
    </>
  );
}

CricketScoringPad.propTypes = {
  onRuns: PropTypes.func.isRequired,
  onWicket: PropTypes.func.isRequired,
  onExtra: PropTypes.func.isRequired,
  freeHit: PropTypes.bool,
  disabled: PropTypes.bool,
  extras: PropTypes.arrayOf(PropTypes.string),
  moreRuns: PropTypes.arrayOf(PropTypes.number),
  runLabel: PropTypes.func,
  pendingExtraLabel: PropTypes.string,
  onPendingExtraRuns: PropTypes.func,
  pendingDisabled: PropTypes.bool,
  wicketHasPopup: PropTypes.bool,
  wicketExpanded: PropTypes.bool,
  extrasOpen: PropTypes.bool,
  onExtrasOpenChange: PropTypes.func,
};
