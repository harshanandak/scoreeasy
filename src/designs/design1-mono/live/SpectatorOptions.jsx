import { useCallback, useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import PropTypes from 'prop-types';
import { BoardMoreButton, BoardOptionsSheet, BoardSheetGroup } from '../scoring/BoardShell';
import { handleModalTabTrap } from '../components/appConfirmUtils';
import ShareLiveMatch from './ShareLiveMatch';

export default function SpectatorOptions({ buttonRef, token, teamA, teamB, tv, onSwitchView }) {
  const [sheet, setSheet] = useState(null);
  const optionsId = useId();
  const close = useCallback(() => {
    setSheet(null);
    buttonRef.current?.focus();
  }, [buttonRef]);

  useEffect(() => {
    if (!sheet) return undefined;
    const handleKey = event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close();
      } else if (sheet === 'options' && event.key === 'Tab') {
        handleModalTabTrap(event, document.getElementById(optionsId));
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [sheet, close, optionsId]);

  return <>
    <BoardMoreButton buttonRef={buttonRef} sheetId={sheet === 'options' ? optionsId : undefined}
      open={sheet === 'options'} onClick={() => setSheet('options')} />
    {sheet === 'options' && createPortal(
      <div className="sb watch-options-host">
        <BoardOptionsSheet id={optionsId} open onClose={close}>
          <BoardSheetGroup>
            <button type="button" className="sb-row" onClick={() => {
              buttonRef.current?.focus();
              setSheet('share');
            }}>Share live score</button>
            <button type="button" className="sb-row" onClick={() => {
              close();
              onSwitchView(!tv);
            }}>{tv ? 'Exit TV view' : 'TV / Projector view'}</button>
          </BoardSheetGroup>
        </BoardOptionsSheet>
      </div>, document.body)}
    {sheet === 'share' && <ShareLiveMatch token={token} teamA={teamA} teamB={teamB} showPublicStatus={false} onClose={close} />}
  </>;
}

SpectatorOptions.propTypes = {
  buttonRef: PropTypes.object.isRequired, token: PropTypes.string.isRequired, teamA: PropTypes.string,
  teamB: PropTypes.string, tv: PropTypes.bool.isRequired, onSwitchView: PropTypes.func.isRequired,
};
