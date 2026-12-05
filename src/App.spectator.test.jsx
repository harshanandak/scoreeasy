import { cleanup, render, screen } from '@testing-library/react';
import { getFunctionName } from 'convex/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { AuthContext } from './auth/AuthContext';
import App from './App';

const { publicProvider, reads } = vi.hoisted(() => {
  vi.stubEnv('VITE_CONVEX_URL', 'https://public-fixture.convex.cloud');
  return { publicProvider: vi.fn(), reads: vi.fn() };
});

vi.mock('convex/react', async importOriginal => ({
  ...await importOriginal(),
  ConvexReactClient: class { constructor(url) { this.url = url; } },
  ConvexProvider: ({ client, children }) => { publicProvider(client.url); return children; },
  useQuery(ref, args) {
    const name = getFunctionName(ref);
    reads(name, args);
    if (name === 'live:listLiveFeed') return [];
    if (name === 'live:getByToken' || name === 'live:getMeta') return null;
    throw new Error(`Unexpected spectator query ${name}`);
  },
  useConvexConnectionState: () => ({ isWebSocketConnected: true }),
  usePaginatedQuery(ref) { reads(getFunctionName(ref)); return { results: [] }; },
}));
vi.mock('./auth/MatchStorageBoundary', () => ({ default() { throw new Error('Entered private storage'); } }));

afterEach(() => { cleanup(); reads.mockClear(); });

it.each([
  ['/live', 'Live now', ['live:listLiveFeed']],
  ['/live/ABC', 'This match is not being shared', ['live:getByToken', 'live:getMeta', 'live:listEvents']],
])('reads only public data on %s while account auth is unresolved', async (path, heading, allowed) => {
  render(<AuthContext.Provider value={{ isLoading: true, isAuthenticated: false, cloudAuthAvailable: false }}>
    <MemoryRouter initialEntries={[path]}><App /></MemoryRouter>
  </AuthContext.Provider>);
  expect(await screen.findByRole('heading', { name: heading }, { timeout: 8000 })).toBeInTheDocument();
  expect(publicProvider).toHaveBeenCalledWith('https://public-fixture.convex.cloud');
  expect(new Set(reads.mock.calls.map(([name]) => name))).toEqual(new Set(allowed));
}, 10000);
