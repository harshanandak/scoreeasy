import { useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { isNativeMobile } from '../../../mobile/platform';
import { saveNativeScoreCard } from '../../../mobile/saveScoreCard';
import { renderScoreCardImage, scoreCardFilename } from '../../../utils/scoreCardImage';

export default function ShareScoreCardButton({ card }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const sharing = useRef(false);

  async function share() {
    if (sharing.current) return;
    sharing.current = true;
    setBusy(true);
    setNotice('Preparing score card…');
    try {
      const png = renderScoreCardImage(card);
      const filename = scoreCardFilename(card.model);
      try {
        if (typeof File === 'function' && navigator.share && navigator.canShare) {
          const files = [new File([png], filename, { type: 'image/png' })];
          if (navigator.canShare({ files })) {
            await navigator.share({ files, title: 'Final score' });
            setNotice('Score card shared.');
            return;
          }
        }
      } catch (error) {
        if (error?.name === 'AbortError') {
          setNotice('Sharing cancelled.');
          return;
        }
        // Some browsers advertise file sharing but decline it at invocation.
      }

      if (isNativeMobile()) {
        const { saved } = await saveNativeScoreCard(png, filename);
        setNotice(saved ? 'Score card saved.' : 'Saving cancelled.');
        return;
      }
      const url = URL.createObjectURL(png);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.append(link);
      try {
        link.click();
        setNotice('Score card download started.');
      } finally {
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
    } catch {
      setNotice('Could not save the score card. Try again.');
    } finally {
      sharing.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="se-ctl" onClick={share} disabled={busy}>Share result</button>
      {notice && <p className="kit-fin-share-note kit-fin-note" role="status">{notice}</p>}
    </>
  );
}

ShareScoreCardButton.propTypes = {
  card: PropTypes.shape({ model: PropTypes.object.isRequired }).isRequired,
};
