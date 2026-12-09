import { cloneElement, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { sportIdentityVars } from '../../../lib/sportIdentity';
import { BoardBar, BoardHeader, BoardOptionsSheet, BoardSheetGroup } from './BoardShell';
import './goalsBoard.css';

// Presentation only. Registry actions and scorer-owned clock/handlers let later goals sports
// opt in without duplicating the board or moving their rules into the view.
export default function TeamGoalsBoard({
  sportConfig, title, subtitle, colourStyle, halves, clock, clockLabel, status, isTimeUp, scoringLocked,
  lastLine, momentTeam, actionCount, canUndo, undoHint, isLive,
  onScore, onUndo, onSwap, onCorrect, onFinish, onDiscard, live, notice, periodControls, period,
}) {
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [selectedTeam, setSelectedTeam] = useState(null);
  const pickerFocus = useRef(null);
  const boardRef = useRef(null);
  const sheetId = useId();
  const actions = sportConfig.config.quickButtons;
  const hasActions = actions?.length > 0;
  const usePicker = sportConfig.id === 'basketball' && hasActions;
  const periodControlsInOptions = period?.phase === 'playing';
  const regulation = period?.regulationCount || period?.durations.length;
  const quarter = usePicker && periodControlsInOptions && period.periodIndex < regulation
    ? `Quarter ${period.periodIndex + 1} of ${regulation}${period.startedAt == null ? ' · paused' : ''}` : '';
  const pickerTeam = !scoringLocked && !optionsOpen ? selectedTeam : null;
  useEffect(() => {
    if (scoringLocked) setSelectedTeam(null);
  }, [scoringLocked]);
  useLayoutEffect(() => {
    if (!pickerFocus.current) return;
    const target = boardRef.current?.querySelector(pickerFocus.current);
    target?.focus({ preventScroll: true });
    pickerFocus.current = null;
  }, [pickerTeam]);
  const openPicker = (team) => {
    pickerFocus.current = '.tgb-picker-title';
    setSelectedTeam(team);
  };
  const dismissPicker = (team) => {
    pickerFocus.current = `[data-pick-team="${team}"]`;
    setSelectedTeam(null);
  };
  const closeAnd = (action) => { action(); setOptionsOpen(false); };
  const contents = (h) => <>
    <span className="tgb-name">{h.name}</span>
    <span key={actionCount} aria-label={`${h.name} score`} className={`tgb-score${hasActions && momentTeam === h.team ? ' tgb-moment' : ''}`}>{h.score}</span>
  </>;

  return (
    <div ref={boardRef} className="sb tgb" data-team-board="" data-goals-board="" style={{ ...colourStyle, ...sportIdentityVars(sportConfig.id) }}>
      <BoardHeader title={title} subtitle={subtitle} sportId={sportConfig.id} isLive={isLive} onFinish={() => { setSelectedTeam(null); onFinish(); }} />
      {notice}
      <p className="sr-only" aria-label="Last action" aria-live="polite">{lastLine}</p>
      <div className="tgb-keys">
        {halves.map((h) => usePicker ? (
          <div key={h.team} className={`tgb-team tgb-team-${h.key} tgb-picker-slot`} data-team={h.key} role="group" aria-label={`Score for ${h.name}`}>
            {pickerTeam === h.team ? (
              <section className="team-point-picker" aria-labelledby={`${sheetId}-points`}
                onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); dismissPicker(h.team); } }}>
                <header className="tgb-picker-head">
                  <h2 className="tgb-picker-title" id={`${sheetId}-points`} tabIndex={-1}>{h.name}<strong aria-label={`${h.name} score`}>{h.score}</strong></h2>
                  <button className="tgb-picker-cancel" type="button" aria-label={`Cancel points for ${h.name}`} onClick={() => dismissPicker(h.team)}>&times;</button>
                </header>
                <div className="tgb-picker-keys" role="group" aria-label={`Points for ${h.name}`}>
                  {actions.map(action => <button type="button" key={action.label} aria-label={`Add ${action.label} for ${h.name}`}
                    onClick={() => { dismissPicker(h.team); onScore(h.team, action.value, action.label); }}>{action.value}</button>)}
                </div>
              </section>
            ) : (
              <button className="tgb-card-button tgb-whole" type="button" data-pick-team={h.team} aria-label={`Choose points for ${h.name}`}
                disabled={scoringLocked} onClick={() => openPicker(h.team)}>{contents(h)}</button>
            )}
          </div>
        ) : hasActions ? (
          <div key={h.team} className={`tgb-team tgb-team-${h.key}`} data-team={h.key} role="group" aria-label={`Score for ${h.name}`}>
            <>
              {contents(h)}
              <div className="tgb-actions">
                {actions.map((action) => <button
                  type="button" key={action.label} disabled={scoringLocked}
                  aria-label={`Add ${action.label} for ${h.name}`}
                  onClick={() => onScore(h.team, action.value, action.label)}
                >{action.label}</button>)}
              </div>
            </>
          </div>
        ) : (
          <button key={h.team} type="button" data-team={h.key} data-action={actionCount % 2}
            className={`tgb-team tgb-team-${h.key} tgb-whole${momentTeam === h.team ? ' tgb-moment' : ''}`}
            disabled={scoringLocked} aria-label={`Add 1 to ${h.name}`}
            onClick={() => onScore(h.team, sportConfig.config.pointIncrement || 1)}>
            {contents(h)}
          </button>
        ))}
      </div>
      {!periodControlsInOptions && periodControls}
      <BoardBar canUndo={canUndo} undoHint={undoHint} onUndo={() => { setSelectedTeam(null); onUndo(); }} sheetId={sheetId} sheetOpen={optionsOpen}
        onMore={() => { setSelectedTeam(null); setOptionsOpen(true); }} progress={<>
          <span className="sb-progress-label">{quarter || status || 'Match clock'}</span>
          <strong className="sb-progress-value" aria-label={clockLabel}>{isTimeUp ? "Time's up!" : quarter ? `${clock.padStart(5, '0')} left` : clock}</strong>
        </>} />
      <BoardOptionsSheet id={sheetId} open={optionsOpen} onClose={() => setOptionsOpen(false)} live={live} onDiscard={onDiscard} rulesSummary={subtitle}>
        {periodControlsInOptions && periodControls && <BoardSheetGroup>
          {cloneElement(periodControls, { onPeriodEnded: () => setOptionsOpen(false) })}
        </BoardSheetGroup>}
        <BoardSheetGroup>
          <button type="button" className="sb-row" onClick={() => closeAnd(onSwap)}>Swap sides</button>
          {halves.map((h) => <button type="button" key={h.team} className="sb-row" disabled={h.correctionDisabled} aria-label={`Subtract one from ${h.name}`} onClick={() => closeAnd(() => onCorrect(h.team))}>
            <span>Correct {h.name}</span><span className="sb-row-aside">−1</span>
          </button>)}
        </BoardSheetGroup>
      </BoardOptionsSheet>
    </div>
  );
}

TeamGoalsBoard.propTypes = {
  sportConfig: PropTypes.object.isRequired,
  title: PropTypes.string.isRequired,
  subtitle: PropTypes.string,
  colourStyle: PropTypes.object.isRequired,
  halves: PropTypes.arrayOf(PropTypes.shape({ key: PropTypes.oneOf(['a', 'b']).isRequired, team: PropTypes.number.isRequired, name: PropTypes.string.isRequired, score: PropTypes.number.isRequired, correctionDisabled: PropTypes.bool })).isRequired,
  clock: PropTypes.string.isRequired,
  clockLabel: PropTypes.string.isRequired,
  status: PropTypes.string,
  isTimeUp: PropTypes.bool,
  scoringLocked: PropTypes.bool,
  lastLine: PropTypes.string.isRequired,
  momentTeam: PropTypes.number,
  actionCount: PropTypes.number.isRequired,
  canUndo: PropTypes.bool.isRequired,
  undoHint: PropTypes.string,
  isLive: PropTypes.bool,
  onScore: PropTypes.func.isRequired,
  onUndo: PropTypes.func.isRequired,
  onSwap: PropTypes.func.isRequired,
  onCorrect: PropTypes.func.isRequired,
  onFinish: PropTypes.func.isRequired,
  onDiscard: PropTypes.func.isRequired,
  live: PropTypes.node,
  notice: PropTypes.node,
  periodControls: PropTypes.node,
  period: PropTypes.object,
};
