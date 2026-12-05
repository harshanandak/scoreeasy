import { lazy, useEffect } from 'react';
import { ConvexProvider, ConvexReactClient } from 'convex/react';
import { Link, Route, Routes, useNavigate } from 'react-router-dom';
import { installNativeDeepLinkHandler } from '../../../mobile/deepLinks';

const Watch = lazy(() => import('../MonoWatchMatch'));
const Feed = lazy(() => import('../index').then(module => ({ default: module.SpectatorFeed })));

// This client never receives a Clerk token. Convex opens its socket on subscription.
const url = import.meta.env.VITE_CONVEX_URL;
const client = url ? new ConvexReactClient(url) : null;

export default function SpectatorRoutes() {
  const navigate = useNavigate();
  useEffect(() => installNativeDeepLinkHandler({ navigate }), [navigate]);
  if (!client) return <main className="kit-screen"><h1>Live scores unavailable</h1><Link to="/">Go to Score Easy</Link></main>;
  return (
    <ConvexProvider client={client}>
      <Routes>
        <Route path="/live" element={<Feed />} />
        <Route path="/live/:token" element={<Watch />} />
      </Routes>
    </ConvexProvider>
  );
}
