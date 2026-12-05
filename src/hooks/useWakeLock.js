import { useEffect } from 'react';

export function useWakeLock(active) {
  useEffect(() => {
    if (!active || !navigator.wakeLock?.request) return undefined;
    let generation = 0;
    let pending = false;
    let lock;

    async function acquire() {
      if (document.visibilityState !== 'visible' || pending || (lock && !lock.released)) return;
      const requestGeneration = generation;
      pending = true;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (requestGeneration !== generation) await next.release();
        else lock = next;
      } catch {
        // The OS can decline a wake lock, for example when battery saver is active.
      } finally {
        if (requestGeneration === generation) pending = false;
      }
    }

    function release() {
      generation++;
      pending = false;
      if (lock && !lock.released) void lock.release().catch(() => {});
      lock = undefined;
    }
    function visibilityChanged() {
      if (document.visibilityState === 'visible') void acquire();
      else release();
    }
    void acquire();
    document.addEventListener('visibilitychange', visibilityChanged);
    return () => {
      document.removeEventListener('visibilitychange', visibilityChanged);
      release();
    };
  }, [active]);
}
