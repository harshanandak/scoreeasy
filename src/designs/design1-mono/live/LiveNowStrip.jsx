import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import '../kit/live.css';
import { useQuery } from 'convex/react';
import { api } from '../../../../convex/_generated/api';
import { useAuth } from '../../../hooks/useAuth';
import KitLiveRow from './KitLiveRow';
import { getSportById } from '../../../models/sportRegistry';

// Compact "Live now" rail for the app home (scoreeasy-3ws). Surfaces the top few
// public live matches; each card links straight to its public watch page
// (/live/:token). Renders NOTHING when there's nothing live (or no cloud) so it
// never adds empty chrome to the home.
const STRIP_LIMIT = 6;

export function LiveNowStripView({ matches, now }) {
  if (matches.length === 0) return null;
  return (
    <section className="live-strip" aria-label="Live now">
      <div className="kit-sec live-strip-head">
        <h2><span aria-hidden="true">●</span> Live now</h2>
        <Link className="kit-live-see-all" to="/live">See all</Link>
      </div>
      <div className="live-rail">
        {matches.map((match) => (
          <div className="kit-live-list" key={match.token}>
            <KitLiveRow item={match} now={now} />
          </div>
        ))}
      </div>
    </section>
  );
}
LiveNowStripView.propTypes = {
  matches: PropTypes.arrayOf(PropTypes.object).isRequired,
  now: PropTypes.number.isRequired,
};

// While the feed loads, hold the rail's space (head + one row) so the home does not jump
// when matches arrive; an empty feed renders nothing at all. The default export only takes
// this branch while the query is live (a skipped/cloud-off query is also undefined).
export function LiveNowStripLoading() {
  return (
    <section className="live-strip live-strip-loading" aria-label="Live now" aria-busy="true">
      <div className="kit-sec live-strip-head">
        <h2><span aria-hidden="true">●</span> Live now</h2>
      </div>
      <div className="live-rail" aria-hidden="true">
        <div className="kit-live-list live-strip-skeleton" />
      </div>
      <span className="sr-only" role="status">Loading live matches…</span>
    </section>
  );
}

export default function LiveNowStrip() {
  const { cloudAuthAvailable } = useAuth();
  const matches = useQuery(api.live.listLiveFeed, cloudAuthAvailable ? { limit: STRIP_LIMIT } : 'skip');
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = globalThis.setInterval(() => setNow(Date.now()), 1000);
    return () => globalThis.clearInterval(timer);
  }, []);

  if (cloudAuthAvailable && matches === undefined) return <LiveNowStripLoading />;
  const registeredMatches = Array.isArray(matches) ? matches.filter((match) => getSportById(match?.sport)) : [];
  return <LiveNowStripView matches={registeredMatches} now={now} />;
}
