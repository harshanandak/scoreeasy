import { act, render, screen, cleanup, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import ErrorBoundary from '../../../components/ErrorBoundary';

const mocks = vi.hoisted(() => ({ feed: undefined, cloud: true, throwErr: false, useQuery: vi.fn() }));

vi.mock('convex/react', () => ({
  useQuery: (ref, args) => {
    mocks.useQuery(ref, args);
    if (mocks.throwErr) throw new Error("Could not find public function for 'live:listLiveFeed'.");
    return mocks.feed;
  },
}));
vi.mock('../../../../convex/_generated/api', () => ({ api: { live: { listLiveFeed: 'live:listLiveFeed' } } }));
vi.mock('../../../hooks/useAuth', () => ({ useAuth: () => ({ cloudAuthAvailable: mocks.cloud }) }));

import LiveNowStrip from './LiveNowStrip';
import MonoLiveNow from './MonoLiveNow';

const item = (token, a, b) => ({
  token,
  sport: 'tennis',
  scorecardKind: 'tennis',
  pointsA: 0,
  pointsB: 0,
  setsA: 1,
  setsB: 0,
  periodLabel: '40-30',
  lastEventAt: 100000,
  teamA: { name: a },
  teamB: { name: b },
});

beforeEach(() => {
  mocks.feed = undefined;
  mocks.cloud = true;
  mocks.throwErr = false;
  mocks.useQuery.mockClear();
  vi.useFakeTimers();
  vi.setSystemTime(112000);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('LiveNowStrip', () => {
  it('skips a removed-sport feed item and keeps a registered one', () => {
    mocks.feed = [{ ...item('old', 'Removed A', 'Removed B'), sport: 'rugby' }, item('kept', 'Reds', 'Blues')];
    render(<MemoryRouter><LiveNowStrip /></MemoryRouter>);
    expect(screen.queryByRole('link', { name: /Removed A versus Removed B/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(2);
    expect(screen.getByRole('link', { name: /Reds versus Blues/i })).toHaveAttribute('href', '/live/kept');
  });

  it('reserves the rail space while loading, distinct from an empty feed', () => {
    mocks.feed = undefined;
    const { container } = render(<MemoryRouter><LiveNowStrip /></MemoryRouter>);
    const strip = screen.getByRole('region', { name: 'Live now' });
    expect(strip).toHaveAttribute('aria-busy', 'true');
    expect(container.querySelector('.live-strip-skeleton')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Loading live matches');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('renders nothing when nothing is live', () => {
    mocks.feed = [];
    const { container } = render(<MemoryRouter><LiveNowStrip /></MemoryRouter>);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing when cloud is unavailable, and skips the query', () => {
    mocks.cloud = false;
    mocks.feed = undefined;
    const { container } = render(<MemoryRouter><LiveNowStrip /></MemoryRouter>);
    expect(mocks.useQuery).toHaveBeenCalledWith('live:listLiveFeed', 'skip');
    expect(container).toBeEmptyDOMElement();
  });

  it('renders the rail of kit live rows linking to each watch page', () => {
    mocks.feed = [item('T1', 'Reds', 'Blues')];
    const { container } = render(<MemoryRouter><LiveNowStrip /></MemoryRouter>);
    expect(mocks.useQuery).toHaveBeenCalledWith('live:listLiveFeed', { limit: 6 }); // compact peek
    expect(screen.getByText(/Live now/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See all' })).toHaveAttribute('href', '/live');
    const row = screen.getByRole('link', { name: /Reds versus Blues/i });
    expect(row).toHaveAttribute('href', '/live/T1');
    expect(row).toHaveClass('kit-live-row');
    expect(container.querySelector('.live-rail')).toBeInTheDocument();
    expect(container.querySelector('.live-card')).toBeNull();
  });


  it('ticks the strip and changes Live to Paused after the shared 90 second boundary', () => {
    mocks.feed = [item('T1', 'Reds', 'Blues')];
    render(<MemoryRouter><LiveNowStrip /></MemoryRouter>);
    expect(screen.getByText('Live')).toHaveClass('kit-live-status');
    // The strip re-reads the clock once a second; the first tick past the 90s rule is at 91s.
    act(() => { vi.advanceTimersByTime(78000); });
    expect(screen.getByText('Live')).toHaveClass('kit-live-status');
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.getByText('Paused')).toHaveClass('kit-live-paused');
  });

  it('the strip and the Live now list read the same feed and show the same matches', () => {
    mocks.feed = [item('T1', 'Reds', 'Blues'), { ...item('T2', 'Alpha', 'Beta'), sport: 'volleyball', scorecardKind: 'volleyball' }];
    const { container } = render(<MemoryRouter><MonoLiveNow /><LiveNowStrip /></MemoryRouter>);
    expect(mocks.useQuery.mock.calls.length).toBeGreaterThan(0);
    expect(mocks.useQuery.mock.calls.every(([ref]) => ref === 'live:listLiveFeed')).toBe(true);
    const page = container.querySelector('.kit-live-screen');
    const strip = container.querySelector('.live-strip');
    const hrefs = (root) => [...root.querySelectorAll('a.kit-live-row')].map((row) => row.getAttribute('href'));
    expect(hrefs(strip)).toEqual(hrefs(page));
    expect(hrefs(strip)).toEqual(['/live/T1', '/live/T2']);
  });

  it('keeps the unit word in the accessible name while the rail hides it visually', () => {
    mocks.feed = [item('T1', 'Reds', 'Blues')];
    render(<MemoryRouter><LiveNowStrip /></MemoryRouter>);
    const row = screen.getByRole('link', { name: /Reds versus Blues/i });
    const unit = within(row).getByLabelText('1 set');
    expect(unit.closest('.live-rail')).not.toBeNull();
    expect(unit.querySelector('small')).toHaveTextContent('set');
    expect(unit).toHaveTextContent('1set');
  });

  it('a query failure (e.g. listLiveFeed not deployed) is contained — host stays up', () => {
    // Mirrors the DashboardLanding wrapping: a render throw from useQuery must be
    // swallowed by the silent ErrorBoundary fallback, never bubbling to the host.
    mocks.throwErr = true;
    const { container } = render(
      <MemoryRouter>
        <div data-testid="host">
          <ErrorBoundary fallback={null} captureToSentry={false}>
            <LiveNowStrip />
          </ErrorBoundary>
        </div>
      </MemoryRouter>,
    );
    // Host survived; the strip rendered nothing.
    expect(screen.getByTestId('host')).toBeInTheDocument();
    expect(container.querySelector('.live-strip')).toBeNull();
  });
});
