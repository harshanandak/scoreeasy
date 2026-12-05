import { useEffect } from 'react';

export function useTvControls(enabled, exit) {
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let pending = false;
    let lock;
    const keepAwake = async () => {
      if (document.visibilityState !== 'visible' || pending || (lock && !lock.released)) return;
      pending = true;
      try {
        lock = await navigator.wakeLock?.request('screen');
        if (!active) await lock?.release();
      } catch { /* Low battery and browser permissions can deny a wake lock. */ }
      finally { pending = false; }
    };
    const onKey = event => {
      if (event.key === 'Escape' && !event.defaultPrevented && !event.repeat) exit();
    };
    void keepAwake();
    window.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', keepAwake);
    return () => {
      active = false;
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', keepAwake);
      lock?.release().catch(() => {});
    };
  }, [enabled, exit]);
}
