import { Suspense, lazy, useLayoutEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Routes, Route, useLocation } from 'react-router-dom';
import { useAuth } from './hooks/useAuth';
import PublicHome from './designs/design1-mono/landing/PublicHome';
import AppLoading from './components/AppLoading';
import { usePendingMatchSaves } from './hooks/usePendingMatchSaves';
import { usePendingLiveFinalizations } from './hooks/usePendingLiveFinalizations';
import { useGuestMatchUploads } from './hooks/useGuestMatchUploads';
import GuestUploadNotice from './components/GuestUploadNotice';
import MatchStorageBoundary from './auth/MatchStorageBoundary';
import { isSpectatorPath } from './auth/bootstrap';
import { hasSignedInHint } from './auth/localAccount';
import { finishAccountStartup, hasDeferredStartup } from './auth/accountStartup';

const Design = lazy(() => import('./designs/design1-mono/index'));
const SpectatorRoutes = lazy(() => import('./designs/design1-mono/live/SpectatorRoutes'));

export default function App() {
  const { isLoading } = useAuth();
  const { pathname } = useLocation();
  if (isSpectatorPath(pathname)) {
    return <Suspense fallback={<AppLoading />}><SpectatorRoutes /></Suspense>;
  }
  return <AccountEntry homeLoading={pathname === '/' && isLoading} />;
}

function AccountEntry({ homeLoading }) {
  const [pending, setPending] = useState(hasDeferredStartup);
  useLayoutEffect(() => {
    if (pending) {
      finishAccountStartup();
      setPending(false);
    }
  }, [pending]);
  if (pending) return <AppLoading />;
  // Cold `/` while auth resolves: a returning scorer (signed-in hint set)
  // waits on loading instead of flashing logged-out marketing before the
  // redirect to `/app`. True first-time visitors still see PublicHome now.
  if (homeLoading) return hasSignedInHint() ? <AppLoading /> : <PublicHome />;
  return <MatchStorageBoundary><AccountApp /></MatchStorageBoundary>;
}

AccountEntry.propTypes = { homeLoading: PropTypes.bool };

function AccountApp() {
  const matchQueue = usePendingMatchSaves();
  const guestUploadNotice = useGuestMatchUploads(matchQueue);
  const liveErrors = usePendingLiveFinalizations();
  return (
    <Suspense fallback={<AppLoading />}>
      <GuestUploadNotice message={guestUploadNotice} />
      {liveErrors.length > 0 && <p role="alert">Live sharing could not sync. Your local scores are saved.</p>}
      <Routes>
        <Route path="/*" element={<Design />} />
      </Routes>
    </Suspense>
  );
}
