import PropTypes from 'prop-types';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { getSportById } from '../../../models/sportRegistry';
import { loadSportTournaments } from '../../../utils/storage';
import { matchVerdict } from '../../../utils/matchVerdict';
import { useAuth } from '../../../hooks/useAuth';
import KitFinish from '../kit/KitFinish';
import KitFinishDetails, { finishHasDetails } from '../kit/KitFinishDetails';
import { finishFromVerdict } from '../kit/finishModel';
import { getFormatLabel } from '../kit/cricketFixture';
import RouteRecoveryActions from './RouteRecoveryActions';
import TournamentMatchSyncStatus from './TournamentMatchSyncStatus';
import MonoSheet from './MonoSheet';

/**
 * Presentational FULL-TIME result for a tournament match: the Kit Finish screen (plan 2026-10-22
 * §9 S3, Kit Craft polish 2026-12-06) built from a matchVerdict plus the stored sets. Pure: no
 * storage, router or engine coupling, so every state (win, draw, abandoned) is directly testable.
 *
 * Action grammar: the one Go is Back to bracket (tournament results never offer Rematch, PR
 * #179), then the full-width Share score card, then the navigation row. The Match details /
 * Full scorecard button only renders when persisted detail exists — never a dead control.
 */
export function MonoMatchResultView({
  verdict,
  team1Name = 'Team 1',
  team2Name = 'Team 2',
  sets,
  match,
  scoringUnit,
  sportId,
  sportName,
  meta,
  team1Colour,
  team2Colour,
  isSignedIn = false,
  cloudAuthAvailable = true,
  date,
  venue,
  reduceMotion,
  onBackToBracket,
  onHistory,
  onHome,
  onSignIn,
  syncStatus,
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const model = finishFromVerdict(verdict, { team1Name, team2Name, sets, match, scoringUnit });
  const hasDetails = finishHasDetails(model);
  const detailsLabel = sportId === 'cricket' ? 'Full scorecard' : 'Match details';
  // The nav row stays one line at 360: short visible label, full wording spoken.
  const detailsShortLabel = sportId === 'cricket' ? 'Scorecard' : 'Details';
  const metaLine = [sportName, meta].filter(Boolean).join(' · ');
  return (
    <>
      <KitFinish
        model={model}
        date={date}
        venue={venue}
        sportId={sportId}
        sportName={sportName}
        meta={meta}
        team1Colour={team1Colour}
        team2Colour={team2Colour}
        reduceMotion={reduceMotion}
        primary={onBackToBracket ? { label: 'Back to bracket', onClick: onBackToBracket } : undefined}
        secondary={[
          ...(hasDetails ? [{ label: detailsShortLabel, ariaLabel: detailsLabel, onClick: () => setDetailsOpen(true) }] : []),
          ...(onHistory ? [{ label: 'History', onClick: onHistory }] : []),
          ...(onHome ? [{ label: 'Home', onClick: onHome }] : []),
        ]}
        footer={
          // This match is already saved locally; signing in does NOT upload this completed guest
          // match (guest -> cloud sync is a separate M1 issue), so the CTA is an honest account
          // benefit, not a promise to save THIS match. Hidden in local/offline auth mode, where
          // there is no cloud to sign into.
          <>{syncStatus}{!isSignedIn && cloudAuthAvailable ? (
            <button type="button" className="kit-fin-signin" onClick={onSignIn}>Sign in</button>
          ) : null}</>
        }
      />
      {hasDetails && (
        <MonoSheet open={detailsOpen} onClose={() => setDetailsOpen(false)} title={detailsLabel}>
          <KitFinishDetails model={model} metaLine={metaLine} date={date} venue={venue} />
        </MonoSheet>
      )}
    </>
  );
}

MonoMatchResultView.propTypes = {
  verdict: PropTypes.shape({
    status: PropTypes.string,
    isDecided: PropTypes.bool,
    isDraw: PropTypes.bool,
    winnerSide: PropTypes.string,
    winnerName: PropTypes.string,
    headline: PropTypes.string,
    scoreLine: PropTypes.string,
    detailLabel: PropTypes.string,
    lineScore: PropTypes.arrayOf(PropTypes.string),
    ariaSummary: PropTypes.string,
  }),
  team1Name: PropTypes.string,
  team2Name: PropTypes.string,
  sets: PropTypes.arrayOf(PropTypes.object),
  match: PropTypes.object,
  scoringUnit: PropTypes.string,
  sportId: PropTypes.string,
  sportName: PropTypes.string,
  meta: PropTypes.string,
  team1Colour: PropTypes.string,
  team2Colour: PropTypes.string,
  isSignedIn: PropTypes.bool,
  cloudAuthAvailable: PropTypes.bool,
  date: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  venue: PropTypes.string,
  reduceMotion: PropTypes.bool,
  onBackToBracket: PropTypes.func,
  onHistory: PropTypes.func,
  onHome: PropTypes.func,
  onSignIn: PropTypes.func,
  syncStatus: PropTypes.node,
};

function formatMeta(format) {
  if (!format) return undefined;
  if (format.type === 'best-of' && format.sets) return `Best of ${format.sets}`;
  if (format.type === 'single') return 'Single set';
  if (format.preset || format.overs) return getFormatLabel(format);
  return undefined;
}

/**
 * Route container: loads the completed match from local tournament storage, builds the verdict
 * for its scoring engine, and wires the result actions to navigation. A
 * missing/incomplete match falls back to a safe recovery surface rather than a broken screen or a
 * route back into the scorer. Tournament results never offer Rematch (PR #179).
 */
export default function MonoMatchResult() {
  const navigate = useNavigate();
  const { sport, id, matchId } = useParams();
  const { isAuthenticated, cloudAuthAvailable } = useAuth();

  const config = getSportById(sport);
  const tournaments = config ? loadSportTournaments(config.storageKey) : [];
  const tournament = tournaments.find((t) => t.id === Number(id) || t.id === id);
  const isMatchId = (m) => m.id === matchId || m.id === Number(matchId);
  const knockout = tournament ? (tournament.knockoutMatches || []).find(isMatchId) : null;
  const match = tournament ? ((tournament.matches || []).find(isMatchId) || knockout) : null;

  if (!config || !tournament || !match || match.status !== 'completed') {
    return (
      <RouteRecoveryActions
        eyebrow="Match result"
        title="Result unavailable"
        message="This match has no completed result to show on this device."
        sportId={config?.id}
      />
    );
  }

  const teamOf = (teamId) => tournament.teams.find((t) => t.id === teamId);
  const team1Name = teamOf(match.team1Id)?.name || 'Unknown';
  const team2Name = teamOf(match.team2Id)?.name || 'Unknown';
  const nonTeamWinner = String(match.winner || '').toLowerCase();
  const winnerSide = match.winner === match.team1Id
    ? 'team1'
    : match.winner === match.team2Id
      ? 'team2'
      : ['draw', 'tie'].includes(nonTeamWinner) ? nonTeamWinner : 'none';

  const verdict = matchVerdict({
    ...match,
    kind: config.engine === 'custom-cricket' ? 'cricket' : config.engine,
    team1: team1Name,
    team2: team2Name,
    winnerSide,
  });
  const format = knockout && tournament.knockoutConfig?.format ? tournament.knockoutConfig.format : tournament.format;

  return (
    <MonoMatchResultView
      verdict={verdict}
      team1Name={team1Name}
      team2Name={team2Name}
      sets={match.sets}
      match={match}
      scoringUnit={config.config?.scoringUnit}
      sportId={config.id}
      sportName={config.name}
      meta={formatMeta(format)}
      team1Colour={match.team1Color || teamOf(match.team1Id)?.color}
      team2Colour={match.team2Color || teamOf(match.team2Id)?.color}
      date={match.completedAt || match.date}
      venue={match.venue || tournament.venue}
      isSignedIn={isAuthenticated}
      cloudAuthAvailable={cloudAuthAvailable}
      syncStatus={<TournamentMatchSyncStatus sport={sport} tournament={tournament} match={match} />}
      onBackToBracket={() => navigate(`/${sport}/tournament/${id}`, { replace: true })}
      onHistory={() => navigate('/history')}
      onHome={() => navigate('/app')}
      onSignIn={() => navigate('/login')}
    />
  );
}
