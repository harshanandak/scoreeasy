import { useId, useState } from 'react';
import PropTypes from 'prop-types';
import { useParams } from 'react-router-dom';
import { sportIdentity } from '../../../lib/sportIdentity';
import { BoardBar, BoardHeader, BoardOptionsSheet, BoardSheetGroup } from './BoardShell';
import './teamBoard.css';

// Team-colour scorer for sets sports. Kit Craft pairs neutral controls with team-colour keys.
// The chrome is the shared board shell (BoardShell.jsx); this file adds what a two-key sets board
// needs: match progress, two point keys, the serving badge and the completed-set chips.
// Presentational only: every number, label and handler comes from the scorer that owns the rules
// (MonoQuickMatch), so the board can't disagree with the match state.
// Progress, Undo and More share the bottom row. Colours come from the team colour engine.

export default function TeamSetsBoard({
  title,
  subtitle,
  sportColour,
  setUnit = 'Set',
  isLive,
  colourStyle,
  halves,
  progressLabel,
  progressValue,
  progressDetail,
  meta = [],
  pointCue,
  setHistory,
  lastLine,
  canUndo,
  undoHint,
  onUndo,
  onPoint,
  onSwap,
  onCorrect,
  onDiscard,
  onFinish,
  live,
  notice,
  scoringDisabled = false,
  controlsDisabled = false,
  options,
}) {
  const [optionsOpen, setOptionsOpen] = useState(false);
  const sheetId = useId();
  const { sport } = useParams();
  const sportCore = sportColour ?? sportIdentity(sport)?.core;
  const hasMark = Boolean(colourStyle['--sport-mark']);

  return (
    <div className="sb tsb" style={{ '--sport-core': sportCore, ...colourStyle }} data-team-board="">
      <BoardHeader title={title} subtitle={subtitle} sportId={sport} isLive={isLive} onFinish={onFinish} finishDisabled={controlsDisabled} />
      {notice}

      <p className="tsb-last sr-only" aria-live="polite">{lastLine}</p>

      <div className="tsb-keys">
        {halves.map((h, i) => (
          <button
            key={h.team}
            type="button"
            className={`tsb-key tsb-key-${h.key}`}
            data-team={h.key}
            data-side={i === 0 ? 'left' : 'right'}
            onClick={() => onPoint(h.team)}
            disabled={scoringDisabled}
            aria-label={`Add point for ${h.name}`}
          >
            {hasMark && h.serving && <span className="tsb-mark" aria-hidden="true" />}
            {h.serving && <span className="tsb-srv sr-only">Serving</span>}
            <span className="tsb-who">{h.name}</span>
            <span className="tsb-big">{h.score}</span>
            {scoringDisabled && <span className="tsb-word">Scoring paused</span>}
          </button>
        ))}
      </div>

      <BoardBar
        canUndo={canUndo}
        undoHint={undoHint}
        progress={<>
          <span className="sb-progress-label">{progressLabel}</span>
          {progressValue && <strong className="sb-progress-value">{progressValue}</strong>}
          {progressDetail && <span className="sr-only">{progressDetail}</span>}
          {meta.map(line => <span key={line} className="tsb-progress-note">{line}</span>)}
          {pointCue && <span className="tsb-point-cue" role="status">{pointCue}</span>}
        </>}
        onUndo={onUndo}
        sheetId={sheetId}
        sheetOpen={optionsOpen}
        onMore={() => setOptionsOpen(true)}
      />

      <BoardOptionsSheet
        id={sheetId}
        open={optionsOpen}
        onClose={() => setOptionsOpen(false)}
        live={live}
        onDiscard={onDiscard}
        rulesSummary={subtitle}
      >
        {setHistory.length > 0 && (
          <div className="tsb-sets" aria-label={`Completed ${setUnit.toLowerCase()}s`}>
            {setHistory.map((s) => (
              <span key={s.label} className="tsb-set">
                {s.label} <b>{s.left}&ndash;{s.right}</b>
                <span className="sr-only">, {s.winnerName} won</span>
              </span>
            ))}
          </div>
        )}
        <BoardSheetGroup>
          <button type="button" className="sb-row" disabled={controlsDisabled} onClick={() => { onSwap(); setOptionsOpen(false); }}>Swap sides</button>
          {halves.map((h) => (
            <button
              key={h.team}
              type="button"
              className="sb-row"
              aria-label={`Subtract one from ${h.name}`}
              onClick={() => onCorrect(h.team)}
              disabled={scoringDisabled || controlsDisabled || h.correctionDisabled}
            >
              <span>Correct {h.name}</span>
              <span className="sb-row-aside">&minus;1</span>
            </button>
          ))}
        </BoardSheetGroup>
        {options}
      </BoardOptionsSheet>
    </div>
  );
}

const half = PropTypes.shape({
  key: PropTypes.oneOf(['a', 'b']).isRequired,
  team: PropTypes.oneOf([1, 2]).isRequired,
  name: PropTypes.string.isRequired,
  score: PropTypes.number.isRequired,
  serving: PropTypes.bool,
  correctionDisabled: PropTypes.bool,
});

TeamSetsBoard.propTypes = {
  scoringDisabled: PropTypes.bool,
  controlsDisabled: PropTypes.bool,
  options: PropTypes.node,
  title: PropTypes.string.isRequired,
  subtitle: PropTypes.string,
  sportColour: PropTypes.string,
  setUnit: PropTypes.string,
  isLive: PropTypes.bool,
  colourStyle: PropTypes.object.isRequired,
  halves: PropTypes.arrayOf(half).isRequired,
  progressLabel: PropTypes.string.isRequired,
  progressValue: PropTypes.string,
  progressDetail: PropTypes.string,
  meta: PropTypes.arrayOf(PropTypes.string),
  pointCue: PropTypes.string,
  setHistory: PropTypes.arrayOf(PropTypes.shape({
    label: PropTypes.string.isRequired,
    left: PropTypes.number.isRequired,
    right: PropTypes.number.isRequired,
    winnerKey: PropTypes.oneOf(['a', 'b']).isRequired,
    winnerName: PropTypes.string.isRequired,
  })).isRequired,
  lastLine: PropTypes.string.isRequired,
  canUndo: PropTypes.bool.isRequired,
  undoHint: PropTypes.string,
  onUndo: PropTypes.func.isRequired,
  onPoint: PropTypes.func.isRequired,
  onSwap: PropTypes.func.isRequired,
  onCorrect: PropTypes.func.isRequired,
  onDiscard: PropTypes.func.isRequired,
  onFinish: PropTypes.func.isRequired,
  live: PropTypes.node,
  notice: PropTypes.node,
};
