import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CloudAuthProvider, { AUTH_LOADING_TIMEOUT_MS } from './CloudAuthProvider';
import { useAuth } from './AuthContext';
import MatchStorageBoundary from './MatchStorageBoundary';
import { lastSignedInAccount, rememberSignedInAccount } from './localAccount';

const mocks = vi.hoisted(() => ({
  storeUser: vi.fn(),
  convexUser: null,
  clerkLoaded: true,
  signedIn: true,
  convexAuthed: true,
}));

vi.mock('@clerk/clerk-react', () => ({
  useUser: () => ({
    isLoaded: mocks.clerkLoaded,
    user: mocks.signedIn ? {
      id: 'user_123',
      imageUrl: '',
      fullName: 'Test User',
      primaryEmailAddress: {
        emailAddress: 'test@example.com',
      },
    } : null,
  }),
}));

vi.mock('convex/react', () => ({
  useConvexAuth: () => ({
    isAuthenticated: mocks.convexAuthed,
    isLoading: false,
  }),
  useMutation: () => mocks.storeUser,
  useQuery: () => mocks.convexUser,
}));

vi.mock('../../convex/_generated/api', () => ({
  api: {
    users: {
      getCurrent: 'users:getCurrent',
      store: 'users:store',
    },
  },
}));

describe('CloudAuthProvider', () => {
  let warnSpy;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    mocks.convexUser = null;
    mocks.clerkLoaded = true;
    mocks.signedIn = true;
    mocks.convexAuthed = true;
    localStorage.clear();
    mocks.storeUser.mockReset();
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warnSpy.mockRestore();
    vi.useRealTimers();
  });

  it('keeps the storeUser retry timer alive across bootstrap rerenders', async () => {
    mocks.storeUser.mockRejectedValue(new Error('temporary failure'));

    render(
      <CloudAuthProvider>
        <div>child</div>
      </CloudAuthProvider>,
    );

    await act(async () => {
      await Promise.resolve();
    });

    expect(mocks.storeUser).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });

    expect(mocks.storeUser).toHaveBeenCalledTimes(2);
  });

  it('persists only the confirmed Clerk account and clears it on confirmed sign-out', () => {
    mocks.convexUser = undefined;
    const { rerender } = render(<CloudAuthProvider><div>child</div></CloudAuthProvider>);
    expect(lastSignedInAccount()).toBe('user_123');
    mocks.clerkLoaded = false;
    mocks.signedIn = false;
    rerender(<CloudAuthProvider><div>child</div></CloudAuthProvider>);
    expect(lastSignedInAccount()).toBe('user_123');
    mocks.clerkLoaded = true;
    rerender(<CloudAuthProvider><div>child</div></CloudAuthProvider>);
    expect(lastSignedInAccount()).toBeNull();
  });

  it('sets a signed-in hint while authenticated and clears it on resolved sign-out', () => {
    mocks.convexUser = undefined;
    const { rerender } = render(<CloudAuthProvider><div>child</div></CloudAuthProvider>);
    expect(localStorage.getItem('se_signed_in_hint')).toBe('1');
    mocks.clerkLoaded = true;
    mocks.signedIn = false;
    mocks.convexAuthed = false;
    rerender(<CloudAuthProvider><div>child</div></CloudAuthProvider>);
    // Auth resolved with no user: signed out.
    expect(localStorage.getItem('se_signed_in_hint')).toBeNull();
  });

  it('keeps the signed-in hint while auth is still resolving', () => {
    localStorage.setItem('se_signed_in_hint', '1');
    mocks.clerkLoaded = false;
    mocks.signedIn = false;
    mocks.convexAuthed = false;
    mocks.convexUser = undefined;
    render(<CloudAuthProvider><div>child</div></CloudAuthProvider>);
    expect(localStorage.getItem('se_signed_in_hint')).toBe('1');
  });
});

describe('CloudAuthProvider auth loading watchdog', () => {
  let warnSpy;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    // Clerk unresolved + no Convex user: auth sticks in loading.
    mocks.convexUser = undefined;
    mocks.clerkLoaded = false;
    mocks.signedIn = false;
    mocks.convexAuthed = true;
    localStorage.clear();
    mocks.storeUser.mockReset();
    mocks.storeUser.mockResolvedValue(undefined);
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warnSpy.mockRestore();
    vi.useRealTimers();
  });

  it('watchdog fires after 12s of stuck loading', () => {
    expect(AUTH_LOADING_TIMEOUT_MS).toBe(12000);
    render(
      <CloudAuthProvider>
        <div>child</div>
      </CloudAuthProvider>,
    );
    expect(screen.getByText('child')).toBeInTheDocument();
    expect(screen.queryByText('Sign in is taking longer than expected')).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(AUTH_LOADING_TIMEOUT_MS);
    });
    expect(screen.getByText('Sign in is taking longer than expected')).toBeInTheDocument();
    expect(screen.queryByText('child')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue offline' })).toBeInTheDocument();
  });

  it('continue offline settles into the app instead of hanging', () => {
    render(
      <CloudAuthProvider>
        <div>child</div>
      </CloudAuthProvider>,
    );
    act(() => {
      vi.advanceTimersByTime(AUTH_LOADING_TIMEOUT_MS);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue offline' }));
    expect(screen.getByText('child')).toBeInTheDocument();
    expect(screen.queryByText('Sign in is taking longer than expected')).not.toBeInTheDocument();
  });

  it('continue offline pins local storage scope and suppresses late-resolving clerkUser', () => {
    rememberSignedInAccount('user_prev');
    const mounts = vi.fn();
    function Probe() {
      const auth = useAuth();
      mounts(auth.clerkUser?.id ?? null);
      return (
        <div data-testid="probe">
          {auth.authMode}|{auth.localAccountId}|{auth.clerkUser ? auth.clerkUser.id : 'none'}
        </div>
      );
    }

    const { rerender } = render(
      <CloudAuthProvider>
        <MatchStorageBoundary>
          <Probe />
        </MatchStorageBoundary>
      </CloudAuthProvider>,
    );
    act(() => {
      vi.advanceTimersByTime(AUTH_LOADING_TIMEOUT_MS);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue offline' }));
    expect(screen.getByTestId('probe')).toHaveTextContent('local|user_prev|none');

    // Clerk finishes loading later in the background — must NOT switch owner or unmount.
    mocks.clerkLoaded = true;
    mocks.signedIn = true;
    rerender(
      <CloudAuthProvider>
        <MatchStorageBoundary>
          <Probe />
        </MatchStorageBoundary>
      </CloudAuthProvider>,
    );
    expect(screen.getByTestId('probe')).toHaveTextContent('local|user_prev|none');
    expect(mounts).not.toHaveBeenCalledWith('user_123');
  });

  it('retry reloads the page for a fresh auth attempt', () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { reload });
    render(
      <CloudAuthProvider>
        <div>child</div>
      </CloudAuthProvider>,
    );
    act(() => {
      vi.advanceTimersByTime(AUTH_LOADING_TIMEOUT_MS);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});
