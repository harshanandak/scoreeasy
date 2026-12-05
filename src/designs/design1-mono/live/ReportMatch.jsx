import { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { useMutation } from 'convex/react';
import { api } from '../../../../convex/_generated/api';
import { getReporterId } from '../../../lib/live/reporterId';

import './watchMatch.css';

// Signed-out report affordance for the public watch page (q7k / Apple 1.2).
// A spectator flags objectionable content by share token + reason; the backend
// dedups per reporter and auto-holds at a threshold. Report is best-effort — a
// failure is swallowed (never blocks the viewer) and the UI always confirms.

const REASONS = [
  { value: 'abuse', label: 'Abuse or harassment' },
  { value: 'hate', label: 'Hate speech' },
  { value: 'sexual', label: 'Sexual content' },
  { value: 'spam', label: 'Spam' },
  { value: 'other', label: 'Something else' },
];

export default function ReportMatch({ token }) {
  const reportMutation = useMutation(api.live.report);
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);

  const dialog = useRef(null);
  useEffect(() => {
    if (open) {
      const sheet = dialog.current;
      if (sheet.showModal) sheet.showModal();
      else sheet.setAttribute('open', '');
      return () => sheet.close?.();
    }
  }, [open]);

  const submit = async (reason) => {
    setOpen(false);
    setDone(true);
    try {
      await reportMutation({ token, reason, reporterId: getReporterId() });
    } catch {
      // Best-effort: a failed report must never break the spectator view.
    }
  };

  if (done) return <p className="watch-note" role="status">Thanks — this match has been reported for review.</p>;
  return <>
    <button type="button" className="watch-link" onClick={() => setOpen(true)}>Report</button>
    {open && <dialog ref={dialog} className="watch-report" aria-label="Report match"
      onCancel={() => setOpen(false)} onClick={event => { if (event.target === dialog.current) setOpen(false); }}>
      <div><h2>Report this match</h2>
        {REASONS.map(reason => <button type="button" className="watch-report-reason" key={reason.value}
          onClick={() => submit(reason.value)}>{reason.label}</button>)}
        <button type="button" className="se-ctl" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </dialog>}
  </>;
}

ReportMatch.propTypes = {
  token: PropTypes.string.isRequired,
};
