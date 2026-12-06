import { onAccountEntry } from '../auth/accountStartup';

// How often a foreground installed PWA re-checks for a new deploy while
// visible. 60s is frequent enough to pick up a deploy during a long match
// without waking the network on every visibility flicker.
export const SW_VISIBILITY_CHECK_THROTTLE_MS = 60000;

let visibilityListener = null;
let visibilityRegistration = null;
let lastVisibilityCheckAt = 0;

function postSkipWaiting(registration) {
  try {
    registration?.waiting?.postMessage({ type: 'SKIP_WAITING' });
  } catch {
    // A waiting worker that refuses the message keeps the old bundle until
    // the next navigation; never break scoring over it.
  }
}

function installVisibilityUpdateCheck(registration) {
  visibilityRegistration = registration;
  if (visibilityListener) return () => removeVisibilityUpdateCheck();
  if (typeof globalThis.document?.addEventListener !== 'function') return () => removeVisibilityUpdateCheck();
  visibilityListener = () => {
    if (globalThis.document?.visibilityState !== 'visible') return;
    const now = Date.now();
    if (now - lastVisibilityCheckAt < SW_VISIBILITY_CHECK_THROTTLE_MS) return;
    lastVisibilityCheckAt = now;
    try {
      const result = visibilityRegistration?.update?.();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch {
      // Offline or a retired worker: the next visible window retries.
    }
  };
  globalThis.document.addEventListener('visibilitychange', visibilityListener);
  return () => removeVisibilityUpdateCheck();
}

function removeVisibilityUpdateCheck() {
  try {
    if (visibilityListener && typeof globalThis.document?.removeEventListener === 'function') {
      globalThis.document.removeEventListener('visibilitychange', visibilityListener);
    }
  } catch {
    // Teardown must never throw during page unload.
  }
  visibilityListener = null;
  visibilityRegistration = null;
}

export function resetServiceWorkerVisibilityStateForTests() {
  removeVisibilityUpdateCheck();
  lastVisibilityCheckAt = 0;
}

export async function initializeServiceWorker({ isNative, isProduction }) {
  if (!('serviceWorker' in navigator)) return undefined;

  if (isNative) {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.map((registration) => registration.unregister()));
    if ('caches' in globalThis) {
      const cacheNames = await caches.keys();
      await Promise.all(cacheNames.map((cacheName) => caches.delete(cacheName)));
    }
    return undefined;
  }

  if (!isProduction) return undefined;

  const register = () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((registration) => {
        // With skipWaiting + clientsClaim the fresh bundle activates on the
        // next navigation/refresh. Tell an already-waiting worker to move now,
        // but never force an unprompted reload mid-session: an open live
        // match keeps scoring on the current bundle until the scorer leaves.
        postSkipWaiting(registration);
        installVisibilityUpdateCheck(registration);
        return registration.update();
      })
      .catch(() => {});
  };

  const registerOnAccountEntry = () => onAccountEntry(register);
  if (globalThis.document?.readyState === 'complete') registerOnAccountEntry();
  else globalThis.addEventListener('load', registerOnAccountEntry, { once: true });
  return undefined;
}
