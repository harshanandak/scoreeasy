// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VitePWA } from 'vite-plugin-pwa';

vi.mock('vite-plugin-pwa', () => ({ VitePWA: vi.fn(() => []) }));

describe('PWA update lifecycle', () => {
  afterEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  it('takes over on next navigation so installed PWAs never sit on a stale deploy', async () => {
    await import('./vite.config.js');
    expect(VitePWA).toHaveBeenCalledTimes(1);
    const options = vi.mocked(VitePWA).mock.calls[0][0];
    expect(options.injectRegister).toBe(false);
    expect(options.registerType).toBe('autoUpdate');
    expect(options.workbox.skipWaiting).toBe(true);
    expect(options.workbox.clientsClaim).toBe(true);
    expect(options.workbox.cleanupOutdatedCaches).toBe(true);
    expect(options.workbox.navigateFallback).toBe('/index.html');
  });

  it('precaches compiled scorer routes without pulling in cloud auth, telemetry or showcases', async () => {
    await import('./vite.config.js');
    const { includeAssets, workbox } = vi.mocked(VitePWA).mock.calls[0][0];
    expect(includeAssets).toBeUndefined();
    expect(workbox.globPatterns).toEqual(['index.html', 'assets/*.{js,css,woff2,svg,png,webp}']);
    expect(workbox.globIgnores).toContain(
      'assets/{vendor-clerk,vendor-sentry,CloudAuthRoot,MonoLogin,MonoSignUp,SSOCallback,*Showcase,LandingDesignA}-*.{js,css}',
    );
    expect(workbox.runtimeCaching.every(({ handler }) => handler === 'NetworkOnly')).toBe(true);
  });
});
