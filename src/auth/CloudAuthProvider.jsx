import PropTypes from 'prop-types';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useUser } from '@clerk/clerk-react';
import { useConvexAuth, useMutation, useQuery } from 'convex/react';
import { api } from '../../convex/_generated/api';
import { AuthContext } from './AuthContext';
import { clearSignedInHint, lastSignedInAccount, rememberSignedInAccount, setSignedInHint } from './localAccount';

function getClerkSyncFingerprint(isAuthenticated, isClerkLoaded, clerkUser) {
  if (!isAuthenticated || !isClerkLoaded || !clerkUser) {
    return null;
  }

  return [
    clerkUser.id,
    clerkUser.imageUrl ?? '',
    clerkUser.fullName ?? '',
    clerkUser.primaryEmailAddress?.emailAddress ?? '',
  ].join('|');
}

export const AUTH_LOADING_TIMEOUT_MS = 12000;

export function AuthTimeoutFallback({ onContinueOffline, onRetry }) {
  return (
    <div className="kit-screen" data-screen="auth-timeout">
      <section className="kit-card kit-empty" aria-labelledby="auth-timeout-title">
        <h1 id="auth-timeout-title">Sign in is taking longer than expected</h1>
        <p>Check your connection, then try again — or keep scoring offline and sign in later.</p>
        <div className="kit-btnstack">
          <button type="button" className="se-go" onClick={onRetry}>
            Try again
          </button>
          <button type="button" className="se-ctl" onClick={onContinueOffline}>
            Continue offline
          </button>
        </div>
      </section>
    </div>
  );
}

AuthTimeoutFallback.propTypes = {
  onContinueOffline: PropTypes.func.isRequired,
  onRetry: PropTypes.func.isRequired,
};

export default function CloudAuthProvider({ children }) {
  const { isAuthenticated, isLoading: isConvexAuthLoading } = useConvexAuth();
  const { user: clerkUser, isLoaded: isClerkLoaded } = useUser();
  useEffect(() => {
    if (isClerkLoaded) rememberSignedInAccount(clerkUser?.id || null);
  }, [isClerkLoaded, clerkUser?.id]);
  useEffect(() => {
    if (isAuthenticated) {
      setSignedInHint();
      return;
    }
    // Clear only once auth has resolved. Clearing mid-load would drop the
    // cold-boot `/` hint before the app reads it and flash logged-out
    // marketing at a returning scorer.
    if (!isConvexAuthLoading && isClerkLoaded) clearSignedInHint();
  }, [isAuthenticated, isConvexAuthLoading, isClerkLoaded]);
  const [authTimedOut, setAuthTimedOut] = useState(false);
  const [offlineOverride, setOfflineOverride] = useState(false);
  const [offlineAccountId, setOfflineAccountId] = useState(null);
  const storeUser = useMutation(api.users.store);
  const [isBootstrappingUser, setIsBootstrappingUser] = useState(false);
  const [storeRetryTick, setStoreRetryTick] = useState(0);
  const isStoreUserInFlightRef = useRef(false);
  const lastStoreFingerprintRef = useRef(null);
  const nextStoreAttemptAtRef = useRef(0);
  const storeRetryTimerRef = useRef(null);
  const convexUser = useQuery(
    api.users.getCurrent,
    isAuthenticated && clerkUser?.id ? { expectedOwnerId: clerkUser.id } : 'skip',
  );
  const clerkSyncFingerprint = getClerkSyncFingerprint(
    isAuthenticated,
    isClerkLoaded,
    clerkUser,
  );

  useEffect(() => {
    if (!isAuthenticated) {
      isStoreUserInFlightRef.current = false;
      setIsBootstrappingUser(false);
      lastStoreFingerprintRef.current = null;
      nextStoreAttemptAtRef.current = 0;
      if (storeRetryTimerRef.current) {
        clearTimeout(storeRetryTimerRef.current);
        storeRetryTimerRef.current = null;
      }
      return;
    }

    if (
      !isClerkLoaded ||
      convexUser === undefined ||
      !clerkSyncFingerprint ||
      isStoreUserInFlightRef.current ||
      Date.now() < nextStoreAttemptAtRef.current ||
      lastStoreFingerprintRef.current === clerkSyncFingerprint
    ) {
      return;
    }

    let cancelled = false;
    isStoreUserInFlightRef.current = true;
    setIsBootstrappingUser(true);

    storeUser()
      .then(() => {
        if (!cancelled) {
          lastStoreFingerprintRef.current = clerkSyncFingerprint;
          nextStoreAttemptAtRef.current = 0;
          if (storeRetryTimerRef.current) {
            clearTimeout(storeRetryTimerRef.current);
            storeRetryTimerRef.current = null;
          }
        }
      })
      .catch((error) => {
        if (!cancelled) {
          nextStoreAttemptAtRef.current = Date.now() + 5000;
          console.warn(
            '[ScoreEasy] Convex user bootstrap failed; retrying later.',
            error,
          );
          if (storeRetryTimerRef.current) {
            clearTimeout(storeRetryTimerRef.current);
          }
          storeRetryTimerRef.current = setTimeout(() => {
            storeRetryTimerRef.current = null;
            setStoreRetryTick((tick) => tick + 1);
          }, 5000);
        }
      })
      .finally(() => {
        if (!cancelled) {
          isStoreUserInFlightRef.current = false;
          setIsBootstrappingUser(false);
        }
      });

    return () => {
      cancelled = true;
      isStoreUserInFlightRef.current = false;
    };
  }, [
    clerkSyncFingerprint,
    convexUser,
    isAuthenticated,
    isClerkLoaded,
    storeRetryTick,
    storeUser,
  ]);

  useEffect(
    () => () => {
      if (storeRetryTimerRef.current) {
        clearTimeout(storeRetryTimerRef.current);
        storeRetryTimerRef.current = null;
      }
    },
    [],
  );

  const isUserReady = !isAuthenticated || Boolean(convexUser);
  const authStillLoading =
    isConvexAuthLoading ||
    !isClerkLoaded ||
    (isAuthenticated &&
      (convexUser === undefined ||
        (convexUser === null && isBootstrappingUser)));
  // Watchdog: Clerk/Convex can stick in loading forever on a broken court
  // connection. After the timeout offer Retry + Continue offline instead of
  // hanging on a skeleton. Continuing offline settles into local mode; the
  // scorer never loses the ability to score.
  useEffect(() => {
    if (!authStillLoading || offlineOverride) return undefined;
    const id = setTimeout(() => setAuthTimedOut(true), AUTH_LOADING_TIMEOUT_MS);
    return () => clearTimeout(id);
  }, [authStillLoading, offlineOverride]);
  useEffect(() => {
    if (!authStillLoading) setAuthTimedOut(false);
  }, [authStillLoading]);
  const isLoading = offlineOverride ? false : authStillLoading;
  const effectiveAuthenticated = offlineOverride ? false : isAuthenticated;
  const value = useMemo(
    () => ({
      authMode: offlineOverride ? 'local' : 'cloud',
      authModeReason: offlineOverride ? 'auth-timeout-offline' : 'available',
      cloudAuthAvailable: !offlineOverride,
      isAuthenticated: effectiveAuthenticated,
      isLoading,
      isUserReady: offlineOverride ? true : isUserReady,
      authTimedOut,
      localAccountId: offlineOverride ? offlineAccountId : null,
      user: offlineOverride ? null : (convexUser ?? null),
      clerkUser: offlineOverride ? null : clerkUser,
      needsUsername: Boolean(
        effectiveAuthenticated && convexUser && !convexUser.username,
      ),
      needsOnboarding: Boolean(
        effectiveAuthenticated && convexUser && !convexUser.onboardedAt,
      ),
    }),
    [authTimedOut, clerkUser, convexUser, effectiveAuthenticated, isLoading, isUserReady, offlineAccountId, offlineOverride],
  );

  if (authTimedOut && authStillLoading && !offlineOverride) {
    return (
      <AuthContext.Provider value={value}>
        <AuthTimeoutFallback
          onRetry={() => globalThis.location?.reload?.()}
          onContinueOffline={() => {
            setOfflineAccountId(lastSignedInAccount());
            setOfflineOverride(true);
          }}
        />
      </AuthContext.Provider>
    );
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

CloudAuthProvider.propTypes = {
  children: PropTypes.node,
};
