import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useWakeLock } from './useWakeLock';

describe('scorer screen wake lock', () => {
  let visible, request, visibility;
  const sentinel = () => ({ released: false, release: vi.fn().mockResolvedValue(undefined) });
  const change = async (state) => {
    visible = state;
    await act(async () => document.dispatchEvent(new Event('visibilitychange')));
  };
  beforeEach(() => {
    visible = 'visible';
    visibility = vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visible);
    request = vi.fn();
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
  });
  afterEach(() => {
    visibility.mockRestore();
    delete navigator.wakeLock;
  });

  it('silently skips unsupported devices', () => {
    delete navigator.wakeLock;
    const { unmount } = renderHook(() => useWakeLock(true));
    expect(unmount).not.toThrow();
  });

  it('waits for an active scorer and releases on completion and unmount', async () => {
    const a = sentinel(), b = sentinel();
    request.mockResolvedValueOnce(a).mockResolvedValueOnce(b);
    const { rerender, unmount } = renderHook(active => useWakeLock(active), { initialProps: false });
    expect(request).not.toHaveBeenCalled();
    await act(async () => rerender(true));
    expect(request).toHaveBeenCalledWith('screen');
    rerender(false);
    expect(a.release).toHaveBeenCalledOnce();
    await change('visible');
    expect(request).toHaveBeenCalledTimes(1);
    await act(async () => rerender(true));
    unmount();
    expect(b.release).toHaveBeenCalledOnce();
  });

  it('asks again after denial and after OS release when the document returns', async () => {
    visible = 'hidden';
    const a = sentinel(), b = sentinel();
    request.mockRejectedValueOnce(new Error('low battery')).mockResolvedValueOnce(a).mockResolvedValueOnce(b);
    const { unmount } = renderHook(() => useWakeLock(true));
    expect(request).not.toHaveBeenCalled();
    await change('visible');
    await change('hidden');
    await change('visible');
    await change('visible');
    expect(request).toHaveBeenCalledTimes(2);
    a.released = true;
    await change('hidden');
    await change('visible');
    expect(request).toHaveBeenCalledTimes(3);
    b.release.mockRejectedValueOnce(new Error('already released'));
    unmount();
  });

  it('coalesces visibility events and releases a request that resolves after unmount', async () => {
    let resolve;
    const lock = sentinel();
    request.mockImplementation(() => new Promise(done => { resolve = done; }));
    const { unmount } = renderHook(() => useWakeLock(true));
    await change('visible');
    expect(request).toHaveBeenCalledOnce();
    unmount();
    await act(async () => resolve(lock));
    expect(lock.release).toHaveBeenCalledOnce();
    await change('visible');
    expect(request).toHaveBeenCalledOnce();
  });

  it('keeps the newer foreground lock when an earlier request settles late', async () => {
    let resolveOld;
    const first = sentinel(), second = sentinel();
    request.mockImplementationOnce(() => new Promise(done => { resolveOld = done; })).mockResolvedValueOnce(second);
    const { unmount } = renderHook(() => useWakeLock(true));
    await change('hidden');
    await change('visible');
    await act(async () => resolveOld(first));
    expect(first.release).toHaveBeenCalledOnce();
    expect(second.release).not.toHaveBeenCalled();
    unmount();
    expect(second.release).toHaveBeenCalledOnce();
  });
});
