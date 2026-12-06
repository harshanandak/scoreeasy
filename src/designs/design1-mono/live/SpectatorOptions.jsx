import { useCallback, useState } from 'react';
import PropTypes from 'prop-types';
import { BoardMoreButton } from '../scoring/BoardShell';
import MonoSheet from '../components/MonoSheet';
import ShareLiveMatch from './ShareLiveMatch';

export default function SpectatorOptions({ buttonRef, token, teamA, teamB, tv, onSwitchView }) {
  const [sheet, setSheet] = useState(null);
  const close = useCallback(() => {
    setSheet(null);
    buttonRef.current?.focus();
  }, [buttonRef]);

  return <>
    <BoardMoreButton buttonRef={buttonRef} open={sheet === 'options'} onClick={() => setSheet('options')} />
    <MonoSheet open={sheet === 'options'} onClose={close} title="Match options">
      <div className="watch-option-list">
        <button type="button" className="watch-option-row" onClick={() => setSheet('share')}>
          <span>Share live score</span>
          <small aria-hidden="true">QR code and link</small>
        </button>
        <button type="button" className="watch-option-row" onClick={() => {
          setSheet(null);
          onSwitchView(!tv);
        }}>
          <span>{tv ? 'Exit TV view' : 'TV / Projector view'}</span>
          <small aria-hidden="true">{tv ? 'Return to the phone layout' : 'Open the large-screen scoreboard'}</small>
        </button>
      </div>
    </MonoSheet>
    {sheet === 'share' && <ShareLiveMatch token={token} teamA={teamA} teamB={teamB} showPublicStatus={false} onClose={close} />}
  </>;
}

SpectatorOptions.propTypes = {
  buttonRef: PropTypes.object.isRequired, token: PropTypes.string.isRequired, teamA: PropTypes.string,
  teamB: PropTypes.string, tv: PropTypes.bool.isRequired, onSwitchView: PropTypes.func.isRequired,
};
