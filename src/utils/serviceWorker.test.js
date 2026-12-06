import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  initializeServiceWorker,
  resetServiceWorkerVisibilityStateForTests,
  SW_VISIBILITY_CHECK_THROTTLE_MS,
} from './serviceWorker';
import { finishAccountStartup } from '../auth/accountStartup';

const PRODUCTION = { isNative: false, isProduction: true };

describe('service worker startup', () => {
  let worker;
  let update;
  let reload;
  let cacheStorage;

  beforeEach(() => {
    update = vi.fn().mockResolvedValue(undefined);
    reload = vi.fn();
    worker = new EventTarget();
    worker.controller = {};
    worker.register = vi.fn().mockResolvedValue({ update });
    worker.getRegistrations = vi.fn().mockResolvedValue([]);
    vi.stubGlobal('navigator', { serviceWorker: worker });
    vi.stubGlobal('location', { hostname: 'scoreeasy.app', reload });
    cacheStorage = { keys: vi.fn().mockResolvedValue(['old-precache']), delete: vi.fn() };
    vi.stubGlobal('caches', cacheStorage);
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('complete');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('checks for updates on launch without replacing a controller or deleting its chunks', async () => {
    // No retired production reset marker: even a first visit must keep the active precache.
    localStorage.clear();
    const addListener = vi.spyOn(worker, 'addEventListener');
    await initializeServiceWorker(PRODUCTION);
    worker.dispatchEvent(new Event('controllerchange'));

    expect(worker.register).toHaveBeenCalledExactlyOnceWith('/sw.js');
    expect(update).toHaveBeenCalledTimes(1);
    expect(addListener).not.toHaveBeenCalled();
    expect(worker.getRegistrations).not.toHaveBeenCalled();
    expect(cacheStorage.keys).not.toHaveBeenCalled();
    expect(cacheStorage.delete).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('registers once after load when startup is still in progress', async () => {
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    await initializeServiceWorker(PRODUCTION);
    expect(worker.register).not.toHaveBeenCalled();
    globalThis.dispatchEvent(new Event('load'));
    globalThis.dispatchEvent(new Event('load'));
    await Promise.resolve();
    expect(worker.register).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
  });

  it('defers offline app and auth chunk downloads until the spectator enters the app', async () => {
    location.pathname = '/live/ABC';
    await initializeServiceWorker(PRODUCTION);
    expect(worker.register).not.toHaveBeenCalled();
    location.pathname = '/play';
    finishAccountStartup();
    expect(worker.register).toHaveBeenCalledExactlyOnceWith('/sw.js');
  });

  it.each(['register', 'update'])('ignores an offline %s failure without reloading', async (method) => {
    if (method === 'register') worker.register.mockRejectedValue(new Error('offline'));
    else update.mockRejectedValue(new Error('offline'));
    await initializeServiceWorker(PRODUCTION);
    await Promise.resolve();
    await Promise.resolve();
    expect(reload).not.toHaveBeenCalled();
  });

  it('cleans retired native workers without navigating', async () => {
    const unregister = vi.fn().mockResolvedValue(true);
    worker.getRegistrations.mockResolvedValue([{ unregister }]);
    await initializeServiceWorker({ ...PRODUCTION, isNative: true });
    expect(unregister).toHaveBeenCalledTimes(1);
    expect(cacheStorage.delete).toHaveBeenCalledExactlyOnceWith('old-precache');
    expect(worker.register).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('does not register in development or on an unsupported browser', async () => {
    await initializeServiceWorker({ ...PRODUCTION, isProduction: false });
    expect(worker.register).not.toHaveBeenCalled();
    vi.stubGlobal('navigator', {});
    await expect(initializeServiceWorker(PRODUCTION)).resolves.toBeUndefined();
  });
});

describe('service worker update handoff', () => {
  let worker;
  let update;
  let postMessage;
  let registration;
  let visibilityStateSpy;

  beforeEach(() => {
    resetServiceWorkerVisibilityStateForTests();
    update = vi.fn().mockResolvedValue(undefined);
    postMessage = vi.fn();
    registration = { update, waiting: { postMessage } };
    worker = new EventTarget();
    worker.register = vi.fn().mockResolvedValue(registration);
    worker.getRegistrations = vi.fn().mockResolvedValue([]);
    vi.stubGlobal('navigator', { serviceWorker: worker });
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('complete');
    visibilityStateSpy = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  });

  afterEach(() => {
    resetServiceWorkerVisibilityStateForTests();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('tells a waiting worker to skip waiting without reloading the match', async () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { hostname: 'scoreeasy.app', reload });
    await initializeServiceWorker({ isNative: false, isProduction: true });
    await Promise.resolve();
    await Promise.resolve();
    expect(worker.register).toHaveBeenCalledExactlyOnceWith('/sw.js');
    expect(postMessage).toHaveBeenCalledExactlyOnceWith({ type: 'SKIP_WAITING' });
    expect(update).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
  });

  it('re-checks for a deploy when the PWA returns to the foreground', async () => {
    vi.stubGlobal('location', { hostname: 'scoreeasy.app', reload: vi.fn() });
    await initializeServiceWorker({ isNative: false, isProduction: true });
    await Promise.resolve();
    await Promise.resolve();
    expect(update).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('throttles foreground update checks to once per minute', async () => {
    expect(SW_VISIBILITY_CHECK_THROTTLE_MS).toBe(60000);
    vi.stubGlobal('location', { hostname: 'scoreeasy.app', reload: vi.fn() });
    await initializeServiceWorker({ isNative: false, isProduction: true });
    await Promise.resolve();
    await Promise.resolve();
    document.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();
    document.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();
    // Launch check + one throttled foreground check: the second foreground
    // event inside the window must not hit the network again.
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('ignores visibility changes while hidden', async () => {
    vi.stubGlobal('location', { hostname: 'scoreeasy.app', reload: vi.fn() });
    await initializeServiceWorker({ isNative: false, isProduction: true });
    await Promise.resolve();
    await Promise.resolve();
    visibilityStateSpy.mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();
    expect(update).toHaveBeenCalledTimes(1);
  });
});
