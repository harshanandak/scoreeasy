import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { forceRerunTriggers } from './scripts/pre-push-tests.mjs';

export default defineConfig({
  plugins: [
    tailwindcss(),
    react(),
    VitePWA({
      injectRegister: false,
      // New deploys take over on next navigation/refresh so installed PWAs
      // never sit on a stale precache; scoring writes stay in localStorage.
      registerType: 'autoUpdate',
      manifest: {
        name: 'Score Easy',
        short_name: 'ScoreEasy',
        description: 'Universal sports score tracking',
        theme_color: '#111111',
        background_color: '#fafafa',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-192.svg',
            sizes: '192x192',
            type: 'image/svg+xml',
          },
          {
            src: '/icons/icon-512.svg',
            sizes: '512x512',
            type: 'image/svg+xml',
          },
          {
            src: '/icons/icon-192-maskable.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: '/icons/icon-512-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        shortcuts: [
          {
            name: 'Start Match',
            short_name: 'Play',
            description: 'Choose a sport and start scoring.',
            url: '/play',
            icons: [{ src: '/icons/icon-192-maskable.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Match History',
            short_name: 'History',
            description: 'Review saved matches.',
            url: '/history',
            icons: [{ src: '/icons/icon-192-maskable.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Statistics',
            short_name: 'Stats',
            description: 'Open scoring statistics.',
            url: '/statistics',
            icons: [{ src: '/icons/icon-192-maskable.png', sizes: '192x192', type: 'image/png' }],
          },
        ],
      },
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        // Keep even unvisited scorer routes available on a cold offline launch.
        globPatterns: ['index.html', 'assets/*.{js,css,woff2,svg,png,webp}'],
        globIgnores: [
          'assets/{vendor-clerk,vendor-sentry,CloudAuthRoot,MonoLogin,MonoSignUp,SSOCallback,*Showcase,LandingDesignA}-*.{js,css}',
        ],
        navigateFallback: '/index.html',
        // Crawler files are real static files; never answer them with the app shell.
        navigateFallbackDenylist: [/^\/(robots\.txt|sitemap\.xml|llms\.txt)$/],
        runtimeCaching: [
          {
            urlPattern: /https:\/\/.*\.convex\.cloud\/.*/i,
            handler: 'NetworkOnly',
          },
          {
            urlPattern: /https:\/\/api\.clerk\.com\/.*/i,
            handler: 'NetworkOnly',
          },
          {
            urlPattern: /https:\/\/.*clerk.*\/.*/i,
            handler: 'NetworkOnly',
          },
        ],
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  build: {
    // Preserve the Vite 6 browser target, including the iOS 15 Capacitor WebView.
    target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari14'],
    sourcemap: false,
    rolldownOptions: {
      output: {
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            { name: 'vendor-react', test: /[\\/]node_modules[\\/](?:react|react-dom|react-router|react-router-dom|scheduler)[\\/]/ },
            { name: 'vendor-convex', test: /[\\/]node_modules[\\/]convex[\\/]/ },
            { name: 'vendor-clerk', test: /[\\/]node_modules[\\/]@clerk[\\/]/ },
            { name: 'vendor-sentry', test: /[\\/]node_modules[\\/]@sentry[\\/]/ },
          ],
        },
      },
    },
  },
  test: {
    forceRerunTriggers,
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test/setup.js',
    css: true,
    testTimeout: 15000,
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.worktrees/**',
      '**/.claude/**',
      '**/android/**/build/**',
      '**/ios/App/App/public/**',
    ],
  },
});
