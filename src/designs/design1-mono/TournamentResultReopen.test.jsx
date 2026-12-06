import { matchStorageKey } from '../../utils/accountStorage';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';
import GenericSetsTournament from './GenericSetsTournament';
import GenericGoalsTournament from './GenericGoalsTournament';
import MonoCricketTournament from './MonoCricketTournament';

vi.mock('convex/react', () => ({
  useConvex: () => ({ query: async () => null }), useMutation: () => vi.fn() }));

function ResultProbe() {
  const { sport, id, matchId } = useParams();
  return <h1>{`Result ${sport} ${id} ${matchId}`}</h1>;
}

function mount(hub, sport, tournamentId) {
  return render(
    <MemoryRouter initialEntries={[`/${sport}/tournament/${tournamentId}`]}>
      <Routes>
        <Route path="/:sport/tournament/:id" element={hub} />
        <Route path="/:sport/tournament/:id/match/:matchId/result" element={<ResultProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

function seedHub(storageKey, tournament) {
  globalThis.localStorage.setItem(
    matchStorageKey(storageKey),
    JSON.stringify([tournament]),
  );
}

const teams = [{ id: 'a', name: 'Alpha' }, { id: 'b', name: 'Beta' }];

// A bracket row for a completed match reopens the winning screen; an in-progress row scores.
describe('completed bracket rows reopen the result screen', () => {
  beforeEach(() => globalThis.localStorage.clear());
  afterEach(cleanup);

  it('volleyball group and knockout rows show View Result for completed matches', async () => {
    seedHub('se_volleyball', {
      id: 'tour-1', name: 'Volley Cup', teams,
      format: { type: 'best-of', sets: 5 },
      phase: 'group',
      matches: [
        {
          id: 'm1', team1Id: 'a', team2Id: 'b', status: 'completed', winner: 'a',
          setsWon1: 3, setsWon2: 1,
          sets: [
            { score1: 25, score2: 20, completed: true }, { score1: 20, score2: 25, completed: true },
            { score1: 25, score2: 18, completed: true }, { score1: 25, score2: 22, completed: true },
          ],
        },
        { id: 'm2', team1Id: 'a', team2Id: 'b', status: 'in-progress' },
      ],
      knockoutMatches: [],
      knockoutConfig: null,
    });
    mount(<GenericSetsTournament />, 'volleyball', 'tour-1');

    expect(await screen.findByRole('button', { name: 'View Result' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Resume Match' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'View Result' }));
    expect(await screen.findByRole('heading', { name: 'Result volleyball tour-1 m1' })).toBeInTheDocument();
  });

  it('football rows show View Result for completed matches', async () => {
    seedHub('se_football', {
      id: 'tour-2', name: 'Football Cup', teams,
      format: { mode: 'free' },
      phase: 'group',
      matches: [
        { id: 'm1', team1Id: 'a', team2Id: 'b', status: 'completed', winner: 'a', score1: 2, score2: 1 },
      ],
      knockoutMatches: [],
      knockoutConfig: null,
    });
    mount(<GenericGoalsTournament />, 'football', 'tour-2');

    fireEvent.click(await screen.findByRole('button', { name: 'View Result' }));
    expect(await screen.findByRole('heading', { name: 'Result football tour-2 m1' })).toBeInTheDocument();
  });

  it('cricket rows show View Result for completed matches', async () => {
    seedHub('se_cricket', {
      id: 'tour-3', name: 'Cricket Cup', teams,
      format: { preset: 'T20', overs: 20, players: 11 },
      phase: 'group',
      matches: [
        {
          id: 'm1', team1Id: 'a', team2Id: 'b', status: 'completed', winner: 'a',
          battingOrder: ['a', 'b'],
          team1Score: { runs: 168, wickets: 7, balls: 120 },
          team2Score: { runs: 170, wickets: 3, balls: 111 },
          format: { preset: 'T20', overs: 20, players: 11 },
        },
      ],
      knockoutMatches: [],
      knockoutConfig: null,
    });
    mount(<MonoCricketTournament />, 'cricket', 'tour-3');

    fireEvent.click(await screen.findByRole('button', { name: 'View Result' }));
    expect(await screen.findByRole('heading', { name: 'Result cricket tour-3 m1' })).toBeInTheDocument();
  });

  it('knockout cards reopen completed knockout matches', async () => {
    seedHub('se_volleyball', {
      id: 'tour-4', name: 'Volley Knockout', teams,
      format: { type: 'best-of', sets: 3 },
      phase: 'knockout', winnerMode: 'knockouts',
      matches: [],
      knockoutConfig: { teamsAdvancing: 2, format: { type: 'best-of', sets: 3 } },
      knockoutMatches: [
        {
          id: 'final', label: 'Final', round: 'final', team1Id: 'a', team2Id: 'b',
          status: 'completed', winner: 'b',
          sets: [
            { score1: 20, score2: 25, completed: true }, { score1: 22, score2: 25, completed: true },
          ],
        },
      ],
    });
    mount(<GenericSetsTournament />, 'volleyball', 'tour-4');

    const knockoutTab = screen.queryByRole('tab', { name: /knockout/i }) || screen.queryByRole('button', { name: /knockout/i });
    if (knockoutTab) fireEvent.click(knockoutTab);
    fireEvent.click(await screen.findByRole('button', { name: 'View Result' }));
    expect(await screen.findByRole('heading', { name: 'Result volleyball tour-4 final' })).toBeInTheDocument();
  });
});
