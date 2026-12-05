# Score Easy

Score Easy is a Vite + React sports scoring app that now ships with Clerk authentication, Convex persistence, and optional Sentry error reporting.

Volleyball, badminton and table-tennis scoring use [versioned match rules](docs/sets-rules.md), with shared quick/tournament service and explicit unknown-server handling. Saved legacy matches retain their compatibility rules.

## Requirements

- [Bun](https://bun.sh/) >=1.2.15 (the pinned version is in `package.json`)
- Node.js 22.18+ (Node 22 in CI), 24.11+ on the Node 24 line, or 26+
- A Clerk publishable key
- A Convex deployment URL
- Optional: Sentry DSN

## Environment Variables

Create a `.env.local` file at the repository root:

```bash
VITE_CLERK_PUBLISHABLE_KEY=pk_test_...
VITE_CONVEX_URL=https://<your-convex-deployment>.convex.cloud
VITE_SENTRY_DSN=https://...
```

`VITE_SENTRY_DSN` is optional. The app will start without it.

Development/internal flags: `VITE_SHOW_INTERNAL_ROUTES` and `VITE_ENABLE_REACT_GRAB`.

For Vercel Preview deployments, use the Clerk development application and a
development Convex deployment. Set the Clerk issuer to match that development
application, for example:

```bash
CLERK_JWT_ISSUER_DOMAIN=https://elegant-seahorse-53.clerk.accounts.dev
```

Set that value on the Convex deployment, not as a Vite client variable. The
Clerk JWT template must be named exactly `convex`.

## Scripts

- `bun run dev` - start the local dev server
- `bun run build` - create a production build
- `bun run preview` - preview the production build locally
- `bun run test` - run the Vitest suite once
- `bun run lint` - run ESLint across the repo
- `bun run type-check` - check the included Convex TypeScript (`checkJs: false` leaves JS/JSX unchecked)

## Setup

```bash
bun install
bun run dev
```

## Deployment

Production deployment is configured as an assets-only Cloudflare Worker
(`wrangler.jsonc` and `.github/workflows/cloudflare-worker-production.yml`). The
Vite `dist` output can also be served by a static host such as Vercel.

Required production environment variables:

- `VITE_CLERK_PUBLISHABLE_KEY`
- `VITE_CONVEX_URL`
- Optional: `VITE_SENTRY_DSN`

Use a `pk_live_...` Clerk key only for `scoreeasy.app` production. Use a
`pk_test_...` Clerk key for Vercel Preview URLs.

Before shipping, run:

```bash
bun run build
bun run test
bun run lint
bun run type-check
```

## Notes

- Auth flows depend on Clerk and Convex being configured together.
- Sentry is only initialized when `VITE_SENTRY_DSN` is present.
- PWA icons live under `public/icons` and are copied into the build output.
