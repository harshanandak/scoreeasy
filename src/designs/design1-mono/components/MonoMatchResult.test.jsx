import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import MonoMatchResult, { MonoMatchResultView } from './MonoMatchResult';

// --- Container wiring fixtures (Sets reference wiring) ---
const rt = vi.hoisted(() => ({
  navigate: vi.fn(),
  params: { sport: 'volleyball', id: '1', matchId: 'm1' },
  tournaments: [],
  auth: { isAuthenticated: false, cloudAuthAvailable: true },
}));
vi.mock('react-router-dom', () => ({
  useNavigate: () => rt.navigate,
  useParams: () => rt.params,
}));
vi.mock('../../../hooks/useAuth', () => ({ useAuth: () => rt.auth }));
vi.mock('../../../utils/storage', () => ({ loadSportTournaments: () => rt.tournaments }));

const completedTournament = {
  id: 1,
  teams: [{ id: 1, name: 'Alpha' }, { id: 2, name: 'Beta' }],
  format: { type: 'best-of', sets: 5 },
  matches: [{
    id: 'm1', team1Id: 1, team2Id: 2, status: 'completed', winner: 1,
    setsWon1: 3, setsWon2: 1,
    sets: [
      { score1: 25, score2: 20, completed: true },
      { score1: 20, score2: 25, completed: true },
      { score1: 25, score2: 18, completed: true },
      { score1: 25, score2: 22, completed: true },
    ],
  }],
  knockoutMatches: [],
};

const decided = {
  verdict: {
    status: 'completed',
    isDecided: true,
    isDraw: false,
    winnerSide: 'team1',
    winnerName: 'Alpha',
    headline: 'Alpha win 3–1',
    scoreLine: '3 – 1',
    detailLabel: 'sets',
    lineScore: ['25–20', '20–25', '25–18', '25–22'],
    ariaSummary: 'Alpha win 3–1. Alpha 3, Beta 1.',
  },
  sets: completedTournament.matches[0].sets,
  sportId: 'volleyball',
  sportName: 'Volleyball',
  team1Name: 'Alpha',
  team2Name: 'Beta',
  isSignedIn: true,
  onBackToBracket: vi.fn(),
  onHistory: vi.fn(),
  onHome: vi.fn(),
  onSignIn: vi.fn(),
};

beforeEach(() => {
  Object.values(decided).forEach((v) => typeof v === 'function' && v.mockClear?.());
});

describe('MonoMatchResultView — decided match (Kit Finish)', () => {
  it('names the winner in the heading and moves focus to it on mount (a11y)', () => {
    render(<MonoMatchResultView {...decided} />);
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading).toHaveTextContent('Winner: Alpha');
    expect(heading).toHaveFocus();
  });

  it('exposes a labelled result region with a spoken summary', () => {
    render(<MonoMatchResultView {...decided} />);
    expect(screen.getByRole('region', { name: /match result/i })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Alpha won. Took the last set 25–22. Alpha 3, Beta 1.');
  });

  it('shows each side on its own team-colour card with its own score', () => {
    render(<MonoMatchResultView {...decided} />);
    const winnerCard = screen.getByTestId('winner-card');
    expect(winnerCard).toHaveTextContent('Alpha');
    expect(winnerCard).toHaveTextContent('3');
    expect(winnerCard).toHaveTextContent('sets');
    const { container } = render(<MonoMatchResultView {...decided} />);
    expect(container.querySelector('.kit-fin-runner')).toHaveTextContent('Beta');
    expect(container.querySelector('.kit-fin-runner')).toHaveTextContent('1');
  });

  it('shows the sets score in board order with one chip per set', () => {
    render(<MonoMatchResultView {...decided} />);
    const chips = within(screen.getByRole('list', { name: 'Set scores' })).getAllByRole('listitem');
    expect(chips.map((c) => c.textContent)).toEqual([
      'Set 1 25–20, Alpha', 'Set 2 20–25, Beta', 'Set 3 25–18, Alpha', 'Set 4 25–22, Alpha',
    ]);
  });

  it('spends the one gold on the Winner tag and draws the trophy and confetti, never the name loop', () => {
    const { container } = render(<MonoMatchResultView {...decided} />);
    expect(container.querySelectorAll('.kit-fin-medallion')).toHaveLength(1);
    expect(screen.getAllByTestId('finish-trophy')).toHaveLength(1);
    expect(screen.queryByTestId('finish-circle')).toBeNull();
  });

  it('drops the confetti under reduced motion but keeps the trophy', () => {
    const { rerender } = render(<MonoMatchResultView {...decided} reduceMotion={false} />);
    rerender(<MonoMatchResultView {...decided} reduceMotion={false} />);
    expect(screen.getAllByTestId('finish-confetti')).toHaveLength(1);
    expect(screen.getAllByTestId('finish-trophy')).toHaveLength(1);
    rerender(<MonoMatchResultView {...decided} reduceMotion />);
    expect(screen.queryByTestId('finish-confetti')).toBeNull();
    expect(screen.getByTestId('winner-card')).not.toHaveClass('is-animated');
    expect(screen.getByTestId('finish-trophy')).toBeInTheDocument();
  });
});

describe('MonoMatchResultView — action grammar', () => {
  it('has no header Done button: the Go is Back to bracket', () => {
    const { container } = render(<MonoMatchResultView {...decided} />);
    expect(screen.queryByRole('button', { name: /^done$/i })).toBeNull();
    expect(container.querySelectorAll('.se-go')).toHaveLength(1);
    const go = screen.getByRole('button', { name: /back to bracket/i });
    expect(go).toHaveClass('se-go');
    fireEvent.click(go);
    expect(decided.onBackToBracket).toHaveBeenCalledTimes(1);
  });

  it('never offers Rematch on a tournament result', () => {
    render(<MonoMatchResultView {...decided} />);
    expect(screen.queryByRole('button', { name: /rematch/i })).not.toBeInTheDocument();
  });

  it('renders the full-width Share score card trigger', () => {
    render(<MonoMatchResultView {...decided} />);
    const share = screen.getByRole('button', { name: /share score card/i });
    expect(share).toHaveClass('se-ctl');
  });

  it('puts working Match details, History and Home in the navigation row', () => {
    render(<MonoMatchResultView {...decided} />);
    fireEvent.click(screen.getByRole('button', { name: /match details/i }));
    expect(screen.getByRole('dialog', { name: /match details/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^history$/i }));
    expect(decided.onHistory).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /^home$/i }));
    expect(decided.onHome).toHaveBeenCalledTimes(1);
  });

  it('omits the Match details button when no persisted detail exists', () => {
    render(<MonoMatchResultView
      {...decided}
      verdict={{
        ...decided.verdict, detailLabel: 'goals', scoreLine: '2 – 0', isDecided: true, isDraw: false,
      }}
      sets={[]}
    />);
    expect(screen.queryByRole('button', { name: /match details/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^history$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^home$/i })).toBeInTheDocument();
  });

  it('renders no disabled dead buttons', () => {
    const { container } = render(<MonoMatchResultView {...decided} />);
    expect([...container.querySelectorAll('button')].filter((b) => b.disabled)).toEqual([]);
  });

  it('offers an honest Sign in CTA for guests only (no promise to save THIS match)', () => {
    const { rerender } = render(<MonoMatchResultView {...decided} isSignedIn={false} />);
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));
    expect(decided.onSignIn).toHaveBeenCalledTimes(1);
    // Guest matches persist locally regardless of auth; signing in does NOT
    // upload this already-completed match (guest -> cloud sync is a separate M1
    // issue), so the CTA must not promise to "save" it.
    expect(screen.queryByRole('button', { name: /save/i })).toBeNull();
    rerender(<MonoMatchResultView {...decided} isSignedIn />);
    expect(screen.queryByRole('button', { name: /sign in/i })).toBeNull();
  });

  it('hides the Sign in CTA when cloud auth is unavailable (local/offline mode)', () => {
    render(<MonoMatchResultView {...decided} isSignedIn={false} cloudAuthAvailable={false} />);
    expect(screen.queryByRole('button', { name: /sign in/i })).toBeNull();
  });

  it('shows the Sign in CTA for a guest when cloud auth is available', () => {
    render(<MonoMatchResultView {...decided} isSignedIn={false} cloudAuthAvailable />);
    expect(screen.getByRole('button', { name: /^sign in$/i })).toBeInTheDocument();
  });
});

describe('MonoMatchResultView — edge states', () => {
  const draw = {
    ...decided,
    sets: [],
    verdict: {
      status: 'completed', isDecided: false, isDraw: true, winnerSide: 'draw',
      winnerName: null, headline: 'Match drawn', scoreLine: '2 – 2',
      detailLabel: 'goals', lineScore: [], ariaSummary: 'Match drawn. Alpha 2, Beta 2.',
    },
  };

  it('shows no winner card, no gold and no hand-drawn moment on a draw', () => {
    const { container } = render(<MonoMatchResultView {...draw} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Match drawn');
    expect(screen.queryByTestId('winner-card')).toBeNull();
    expect(container.querySelector('.kit-fin-medallion')).toBeNull();
    expect(screen.queryByTestId('finish-confetti')).toBeNull();
    expect(screen.queryByTestId('finish-trophy')).toBeNull();
    expect(screen.getByTestId('level-card')).toHaveTextContent('2–2');
  });

  it('renders an abandoned match honestly', () => {
    const abandoned = {
      ...decided,
      verdict: {
        status: 'abandoned', isDecided: false, isDraw: false, winnerSide: 'none',
        winnerName: null, headline: 'Abandoned · no result', scoreLine: '1 – 0',
        detailLabel: null, lineScore: [], ariaSummary: 'Abandoned · no result.',
      },
    };
    const { container } = render(<MonoMatchResultView {...abandoned} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Abandoned · no result');
    expect(screen.getByText('No result')).toBeInTheDocument();
    expect(container.querySelector('.kit-fin-medallion')).toBeNull();
  });
});

describe('MonoMatchResult — Sets container wiring', () => {
  beforeEach(() => {
    rt.navigate.mockClear();
    rt.tournaments = [completedTournament];
    rt.params = { sport: 'volleyball', id: '1', matchId: 'm1' };
    rt.auth = { isAuthenticated: false, cloudAuthAvailable: true };
  });

  it('hides the Sign in CTA when the auth context has no cloud auth available', () => {
    rt.auth = { isAuthenticated: false, cloudAuthAvailable: false };
    render(<MonoMatchResult />);
    expect(screen.queryByRole('button', { name: /sign in/i })).toBeNull();
  });

  it('shows the Sign in CTA when cloud auth is available and the user is a guest', () => {
    rt.auth = { isAuthenticated: false, cloudAuthAvailable: true };
    render(<MonoMatchResult />);
    expect(screen.getByRole('button', { name: /^sign in$/i })).toBeInTheDocument();
  });

  it('builds the Finish from a completed Sets match in storage', () => {
    render(<MonoMatchResult />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Winner: Alpha');
    expect(screen.getByTestId('winner-card')).toHaveTextContent('3');
    expect(screen.getByText('Volleyball · Best of 5')).toBeInTheDocument();
    expect(screen.getByText(/25–20/)).toBeInTheDocument();
  });

  it('uses the saved cricket innings and chase margin when the second team batted first', () => {
    rt.params.sport = 'cricket';
    rt.tournaments = [{ ...completedTournament, matches: [{
      id: 'm1', team1Id: 1, team2Id: 2, winner: 1, status: 'completed', battingOrder: [2, 1],
      team1Score: { runs: 101, wickets: 6 }, team2Score: { runs: 100, wickets: 9 },
      format: { players: 11 },
    }] }];
    render(<MonoMatchResult />);
    expect(screen.getByTestId('winner-card')).toHaveTextContent('101/6');
    expect(screen.getByTestId('winner-card')).toHaveTextContent('Won by 4 wickets');
    expect(screen.getByRole('status')).toHaveTextContent('Beta 100/9');
  });

  it('uses the sport scoring unit for a tournament goal or point margin', () => {
    rt.params.sport = 'basketball';
    rt.tournaments = [{ ...completedTournament, matches: [{
      id: 'm1', team1Id: 1, team2Id: 2, winner: 2, status: 'completed', score1: 59, score2: 65,
    }] }];
    render(<MonoMatchResult />);
    expect(screen.getByTestId('winner-card')).toHaveTextContent('Won by 6 points');
    expect(screen.getByRole('status')).toHaveTextContent('Alpha 59, Beta 65');
  });

  // MonoTennisLiveScore's tournament save persists sets[] + winner and NO
  // setsWon1/setsWon2, so the container must derive the tally rather than default
  // it to 0 — otherwise a real 2–1 win headlines "0–0" above its own set scores.
  it('derives the result for a stored match that has only sets[] (tennis, with a tiebreak)', () => {
    rt.tournaments = [{
      ...completedTournament,
      matches: [{
        id: 'm1', team1Id: 1, team2Id: 2, status: 'completed', winner: 1,
        sets: [
          { score1: 6, score2: 4, completed: true },
          { score1: 3, score2: 6, completed: true },
          { score1: 7, score2: 6, tiebreakPoints1: 7, tiebreakPoints2: 5, completed: true, isTiebreak: true },
        ],
      }],
    }];
    render(<MonoMatchResult />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Winner: Alpha');
    expect(screen.getByTestId('winner-card')).toHaveTextContent('2');
    expect(screen.getByText('Took the last set 7–6')).toBeInTheDocument();
    expect(screen.getByText('7–6 (7–5)')).toBeInTheDocument();
  });

  it('routes Back to bracket to the bracket, REPLACING the Result entry', () => {
    // Result is pushed on top of the pre-scorer route (the unwind fix), so leaving
    // it must replace the Result entry — otherwise Back after Done re-enters a
    // stale Result screen. The stack contract must hold in both directions.
    render(<MonoMatchResult />);
    fireEvent.click(screen.getByRole('button', { name: /back to bracket/i }));
    expect(rt.navigate).toHaveBeenCalledWith('/volleyball/tournament/1', { replace: true });
  });

  it('puts Match details, History and Home in the navigation row and no Rematch', () => {
    render(<MonoMatchResult />);
    expect(screen.getByRole('region', { name: 'Match result' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /rematch/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /match details/i }));
    expect(screen.getByRole('dialog', { name: /match details/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^history$/i }));
    expect(rt.navigate).toHaveBeenCalledWith('/history');
    fireEvent.click(screen.getByRole('button', { name: /^home$/i }));
    expect(rt.navigate).toHaveBeenCalledWith('/app');
    expect(rt.navigate).not.toHaveBeenCalledWith(expect.stringContaining('/score'));
  });

  it('falls back to a safe recovery surface when the match is missing', () => {
    rt.tournaments = [];
    render(<MonoMatchResult />);
    expect(screen.getByText(/result unavailable/i)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /winner/i })).toBeNull();
  });

  it('resolves a completed tournament stored under a STRING id', () => {
    // Tournament ids may be non-numeric (e.g. 'cup-1'); every other mono loader
    // matches both Number(id) and the raw string, so the result screen must too —
    // otherwise a valid stored tournament opens everywhere except its result.
    rt.tournaments = [{ ...completedTournament, id: 'cup-1' }];
    rt.params = { sport: 'volleyball', id: 'cup-1', matchId: 'm1' };
    render(<MonoMatchResult />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Winner: Alpha');
    expect(screen.queryByText(/result unavailable/i)).toBeNull();
  });

  it('does not render a result for an in-progress match', () => {
    rt.tournaments = [{
      ...completedTournament,
      matches: [{ ...completedTournament.matches[0], status: 'in-progress', winner: null }],
    }];
    render(<MonoMatchResult />);
    expect(screen.getByText(/result unavailable/i)).toBeInTheDocument();
  });
});
