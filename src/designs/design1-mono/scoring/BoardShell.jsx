import { useEffect, useId, useRef } from 'react';
import PropTypes from 'prop-types';
import { getSportById } from '../../../models/sportRegistry';
import { SportBadge } from '../kit/KitParts';
import './boardShell.css';

// The scorer chrome every sport's board shares (Kit plan 2026-10-22, F0): the header (title,
// subtitle, Live, Finish), the bottom thumb bar (Undo with where it goes back to, and
// More), and the options sheet with Discard in its own group. A board renders these inside a root
// with the `sb` class and puts its own sport-specific surface (point keys, run pad, ...) between
// the header and the bar. Presentational only: every label and handler comes from the scorer that
// owns the rules, so the chrome can't disagree with the match state.

/** Header: title + subtitle, Live (only while shared live) and Finish. */
export function BoardHeader({ title, subtitle, sportId, isLive, onFinish, finishDisabled = false }) {
  const sport = sportId && getSportById(sportId);
  return (
    <header className="sb-top">
      {sport && <SportBadge sportId={sportId} />}
      <div className="sb-title">
        <b>{sport ? sport.name : title}</b>
        {sport ? <small title={title}>{title}</small> : subtitle && <small>{subtitle}</small>}
        {sport && subtitle && <span className="sr-only">{subtitle}</span>}
      </div>
      {isLive && <span className="sb-live">Live</span>}
      <button type="button" className="se-ctl sb-finish" onClick={onFinish} disabled={finishDisabled}>Finish</button>
    </header>
  );
}

BoardHeader.propTypes = {
  finishDisabled: PropTypes.bool,
  title: PropTypes.string.isRequired,
  subtitle: PropTypes.string,
  sportId: PropTypes.string,
  // Still accepted from older callers. The wash takes --sport-core from the board root.
  sportColour: PropTypes.string,
  isLive: PropTypes.bool,
  onFinish: PropTypes.func.isRequired,
};

/** Bottom thumb bar: Undo stays visible when there is nothing to undo. */
export function BoardBar({ canUndo, undoHint, onUndo, progress, sheetId, sheetOpen, onMore, undoLabel = 'Undo last action', moreLabel = 'Match options' }) {
  const descriptionId = useId();
  const description = canUndo ? undoHint : 'Nothing to undo';
  const hasProgress = Boolean(progress);
  return (
    <div className={`sb-bar${hasProgress ? ' sb-bar-progress' : ''}`} role="group" aria-label="Match tools">
      <button type="button" className="se-ctl sb-undo" onClick={onUndo} disabled={!canUndo} aria-label={undoLabel}
        title={description || undefined} aria-describedby={hasProgress && description ? descriptionId : undefined}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 14 4 9l5-5" /><path d="M4 9h11a5 5 0 0 1 0 10h-2" />
        </svg>
        <span className="sb-undo-t">Undo</span>
        {hasProgress
          ? description && <span id={descriptionId} className="sr-only">{description}</span>
          : <span className="sb-undo-w">{description}</span>}
      </button>
      {hasProgress && <div className="sb-progress" role="group" aria-label="Match progress">{progress}</div>}
      <BoardMoreButton label={moreLabel} sheetId={sheetId} open={sheetOpen} onClick={onMore} showLabel={hasProgress} />
    </div>
  );
}

BoardBar.propTypes = {
  undoLabel: PropTypes.string,
  moreLabel: PropTypes.string,
  canUndo: PropTypes.bool.isRequired,
  undoHint: PropTypes.string,
  progress: PropTypes.node,
  onUndo: PropTypes.func.isRequired,
  sheetId: PropTypes.string.isRequired,
  sheetOpen: PropTypes.bool.isRequired,
  onMore: PropTypes.func.isRequired,
};

export function BoardMoreButton({ label = 'Match options', sheetId, open, onClick, buttonRef, showLabel }) {
  return (
    <button type="button" ref={buttonRef} className="se-ctl sb-more" aria-label={label}
      aria-haspopup="dialog" aria-expanded={open} aria-controls={sheetId} onClick={onClick}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2.2" /><circle cx="12" cy="12" r="2.2" /><circle cx="19" cy="12" r="2.2" /></svg>
      {showLabel && <span>More</span>}
    </button>
  );
}
BoardMoreButton.propTypes = {
  label: PropTypes.string, sheetId: PropTypes.string, open: PropTypes.bool.isRequired,
  onClick: PropTypes.func.isRequired, buttonRef: PropTypes.object,
  showLabel: PropTypes.bool,
};

/** A hairline group of rows inside the options sheet. */
export function BoardSheetGroup({ children }) {
  return <div className="sb-sheet-group">{children}</div>;
}

BoardSheetGroup.propTypes = { children: PropTypes.node };

/**
 * Options sheet. The board passes its sport-specific content (completed sets, swap, corrections)
 * as children; Discard always sits last, in its own group, in danger ink.
 * `rulesSummary` is the configured format/rules line (points to win, win by, draws) shown
 * read-only at the top: boards that pass sportId show the sport name + matchup in the header
 * and keep that line sr-only there, so sighted scorers verify it here instead (#303).
 */
export function BoardOptionsSheet({ id, open, onClose, live, onDiscard, rulesSummary, children }) {
  const closeRef = useRef(null);
  useEffect(() => {
    if (open) closeRef.current?.focus();
  }, [open]);

  // Kept mounted while closed (hidden) so the live-sharing bar inside keeps running.
  return (
    <div className="sb-sheet-layer" hidden={!open}>
      <button type="button" className="sb-scrim" aria-label="Close match options" tabIndex={-1} onClick={onClose} />
      <div id={id} className="sb-sheet" role="dialog" aria-modal="true" aria-label="Match options">
        <div className="sb-sheet-head">
          <b>Match options</b>
          <button ref={closeRef} type="button" className="se-ctl sb-sheet-close" onClick={onClose}>Done</button>
        </div>
        {/* Open-only: the sheet stays mounted while closed for the live bar, and a
            second copy of the header's (sr-only) rules line must not linger in the DOM. */}
        {open && rulesSummary && (
          <div className="sb-sheet-rules" role="group" aria-label="Match rules">
            <span className="sb-sheet-rules-label">Match rules</span>
            <span className="sb-sheet-rules-text">{rulesSummary}</span>
          </div>
        )}
        {live && <div className="sb-sheet-live">{live}</div>}
        {children}
        {onDiscard && <BoardSheetGroup>
          <button type="button" className="sb-row sb-row-danger" onClick={() => { onClose(); onDiscard(); }}>Discard match</button>
        </BoardSheetGroup>}
      </div>
    </div>
  );
}

BoardOptionsSheet.propTypes = {
  id: PropTypes.string.isRequired,
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  live: PropTypes.node,
  onDiscard: PropTypes.func,
  rulesSummary: PropTypes.string,
  children: PropTypes.node,
};
