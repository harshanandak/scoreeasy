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

export default function LiveNowStrip() {
  const { cloudAuthAvailable } = useAuth();
  const matches = useQuery(api.live.listLiveFeed, cloudAuthAvailable ? { limit: STRIP_LIMIT } : 'skip');
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = globalThis.setInterval(() => setNow(Date.now()), 1000);
    return () => globalThis.clearInterval(timer);
  }, []);

  const registeredMatches = Array.isArray(matches) ? matches.filter((match) => getSportById(match?.sport)) : [];
  return <LiveNowStripView matches={registeredMatches} now={now} />;
}
