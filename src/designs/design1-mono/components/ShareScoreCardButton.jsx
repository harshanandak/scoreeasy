import { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { isNativeMobile } from '../../../mobile/platform';
import { saveNativeScoreCard } from '../../../mobile/saveScoreCard';
import { renderScoreCardImage, scoreCardFilename } from '../../../utils/scoreCardImage';
import '../scoring/boardShell.css';
import '../kit/finish.css';

function ShareIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M12 15V3M7.5 7.5L12 3l4.5 4.5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
    </svg>
  );
}

function cardText(card) {
  const model = card?.model;
  if (!model) return 'Score Easy result';
  const title = model.outcome === 'none' ? 'No result' : 'Full time';
  const head = [title, card.sportName, card.meta].filter(Boolean).join(' · ');
  const score = `${model.team1.name} ${model.team1.score} – ${model.team2.name} ${model.team2.score}`;
  const lines = [head, model.outcome === 'win' && model.detail ? `${model.headline}: ${model.detail}` : model.headline, score];
  if (Array.isArray(model.chips) && model.chips.length > 0) {
    lines.push(model.chips.map((chip) => `${chip.label} ${chip.score}`).join(' · '));
  }
  return lines.join('\n');
}

/**
 * The end-game share control: a full-width "Share score card" trigger that opens the Kit Craft
 * share sheet with the live 4:5 preview. The PNG renders ONCE when the sheet opens (fonts load
 * first), so tapping Share image calls navigator.share synchronously inside the user gesture.
 */
export default function ShareScoreCardButton({ card }) {
  const [open, setOpen] = useState(false);
  const [blob, setBlob] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [preparing, setPreparing] = useState(false);
  const [notice, setNotice] = useState('');
  const triggerRef = useRef(null);
  const closeRef = useRef(null);
  const preparingRef = useRef(false);

  const model = card?.model;
  const filename = model ? scoreCardFilename(model) : 'scoreeasy.png';
  const previewLabel = model
    ? `Preview of the 4 by 5 score card: ${model.team1.name} ${model.team1.score}, ${model.team2.name} ${model.team2.score}`
    : 'Score card preview';

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  useEffect(() => {
    if (!open) return undefined;
    closeRef.current?.focus();
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    globalThis.addEventListener('keydown', onKey);
    return () => globalThis.removeEventListener('keydown', onKey);
  }, [open ]);

  async function openSheet() {
    if (preparingRef.current) return;
    preparingRef.current = true;
    setOpen(true);
    setBlob(null);
    setNotice('Preparing score card…');
    setPreparing(true);
    try {
      const png = await renderScoreCardImage(card);
      setBlob(png);
      setPreviewUrl((previous) => {
        if (previous) URL.revokeObjectURL(previous);
        return URL.createObjectURL(png);
      });
      setNotice('This is the exact image that gets shared · 1080 × 1350');
    } catch {
      setNotice('Could not prepare the score card. Try again.');
    } finally {
      setPreparing(false);
      preparingRef.current = false;
    }
  }

  function closeSheet() {
    setOpen(false);
    setNotice('');
    triggerRef.current?.focus();
  }

  // Synchronous into navigator.share: the blob rendered when the sheet opened, so file
  // sharing stays inside this tap's user activation, including on WebKit.
  function shareImage() {
    if (!blob) {
      setNotice('The score card is still preparing. Try again in a moment.');
      return;
    }
    try {
      if (typeof File === 'function' && navigator.share && navigator.canShare) {
        const files = [new File([blob], filename, { type: 'image/png' })];
        if (navigator.canShare({ files })) {
          const shared = navigator.share({ files, title: 'Final score' });
          if (shared && typeof shared.then === 'function') {
            shared.then(
              () => setNotice('Score card shared.'),
              (error) => setNotice(error?.name === 'AbortError' ? 'Sharing cancelled.' : 'Could not share the score card. Try again.'),
            );
          } else {
            setNotice('Score card shared.');
          }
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
    setNotice('Sharing is not available on this device. Use Save PNG.');
  }

  async function savePng() {
    if (!blob) {
      setNotice('The score card is still preparing. Try again in a moment.');
      return;
    }
    if (isNativeMobile()) {
      try {
        const { saved } = await saveNativeScoreCard(blob, filename);
        setNotice(saved ? 'Score card saved.' : 'Saving cancelled.');
      } catch {
        setNotice('Could not save the score card. Try again.');
      }
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    try {
      link.click();
      setNotice('Score card download started.');
    } catch {
      setNotice('Could not save the score card. Try again.');
    } finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }
  }

  async function copyText() {
    try {
      await navigator.clipboard.writeText(cardText(card));
      setNotice('Result copied.');
    } catch {
      try {
        const area = document.createElement('textarea');
        area.value = cardText(card);
        document.body.append(area);
        area.select();
        document.execCommand('copy');
        area.remove();
        setNotice('Result copied.');
      } catch {
        setNotice('Could not copy the result. Try again.');
      }
    }
  }

  return (
    <>
      <button ref={triggerRef} type="button" className="se-ctl fin-share" onClick={openSheet}>
        <ShareIcon />
        Share score card
      </button>
      {open && (
        <div className="sb-sheet-layer" role="dialog" aria-modal="true" aria-labelledby="share-title">
          <div className="sb-scrim" role="presentation" onMouseDown={closeSheet} onTouchStart={closeSheet} />
          <div className="sb-sheet">
            <div className="sb-sheet-head">
              <b id="share-title">Share score card</b>
              <button ref={closeRef} type="button" className="se-ctl sb-sheet-close" onClick={closeSheet}>Done</button>
            </div>
            <div className="kit-fin-level share-frame">
              {previewUrl ? (
                <img src={previewUrl} alt={previewLabel} />
              ) : (
                <p className="kit-fin-note">{preparing ? 'Preparing score card…' : 'No preview yet.'}</p>
              )}
            </div>
            {notice && <p className="kit-fin-note" role="status">{notice}</p>}
            <button type="button" className="se-go" onClick={shareImage} disabled={!blob}>
              <ShareIcon />
              Share image
            </button>
            <div className="fin-nav fin-nav-2">
              <button type="button" className="se-ctl" onClick={savePng} disabled={!blob}>Save PNG</button>
              <button type="button" className="se-ctl" onClick={copyText}>Copy text</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

ShareScoreCardButton.propTypes = {
  card: PropTypes.shape({
    model: PropTypes.object.isRequired,
    sportId: PropTypes.string,
    sportName: PropTypes.string,
    meta: PropTypes.string,
    date: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    venue: PropTypes.string,
    team1Colour: PropTypes.string,
    team2Colour: PropTypes.string,
  }).isRequired,
};
