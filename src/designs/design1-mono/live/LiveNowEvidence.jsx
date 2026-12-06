import { Link } from 'react-router-dom';
import { sportIdentity } from '../../../lib/sportIdentity';
import { DEFAULT_TEAM_COLOURS, PRESETS } from '../../../lib/teamColour';
import { KitTop, KitWash } from '../kit/KitParts';
import { LiveNowFeedView } from './MonoLiveNow';
import { LiveNowStripView } from './LiveNowStrip';
import '../kit/live.css';
import './watchMatch.css';

const NOW = 100000;
// Shipped team colour presets, so the evidence adds no raw colour literals.
const RED = DEFAULT_TEAM_COLOURS.a;
const BLUE = DEFAULT_TEAM_COLOURS.b;
const GREEN = PRESETS['Black v Green'][1];
const ORANGE = PRESETS['Purple v Orange'][1];

export const LIVE_NOW_EVIDENCE_FEED = [
  {
    token: 'evidence-volleyball', sport: 'volleyball', scorecardKind: 'volleyball',
    teamA: { name: 'Chennai Challengers', color: RED }, teamB: { name: 'Mumbai Mavericks', color: BLUE },
    pointsA: 18, pointsB: 16, setsA: 1, setsB: 1, periodLabel: 'Set 3', lastEventAt: NOW - 12000,
  },
  {
    token: 'evidence-cricket', sport: 'cricket', scorecardKind: 'cricket',
    teamA: { name: 'Chennai CC', color: RED }, teamB: { name: 'Mumbai CC', color: BLUE },
    pointsA: 168, pointsB: 142, setsA: 0, setsB: 0, periodLabel: 'Mumbai CC 142/3 (16.4) · Target 169', lastEventAt: NOW - 31000,
  },
  {
    token: 'evidence-kabaddi', sport: 'kabaddi', scorecardKind: 'goals',
    teamA: { name: 'Chennai Raiders', color: RED }, teamB: { name: 'Mumbai Warriors', color: BLUE },
    pointsA: 15, pointsB: 10, setsA: 0, setsB: 0, periodLabel: '1st half', lastEventAt: NOW - 48000,
  },
  {
    token: 'evidence-badminton', sport: 'badminton', scorecardKind: 'volleyball',
    teamA: { name: 'Anika Rao', color: GREEN }, teamB: { name: 'Meera Nair', color: ORANGE },
    pointsA: 9, pointsB: 7, setsA: 1, setsB: 0, periodLabel: 'Game 2', lastEventAt: NOW - 134000,
  },
];

function LivePageEvidence() {
  return (
    <div className="kit-screen kit-live-screen" data-screen="live">
      <KitWash from={sportIdentity('hockey')?.tint} to={sportIdentity('kabaddi')?.tint} />
      <KitTop title="Live">
        <nav className="watch-nav" aria-label="Site">
          <Link className="watch-link" to="/">Home</Link>
          <Link className="watch-link" to="/play">Score a match</Link>
        </nav>
      </KitTop>
      <h1 className="kit-title">Live now</h1>
      <LiveNowFeedView feed={LIVE_NOW_EVIDENCE_FEED} now={NOW} />
    </div>
  );
}

export default function LiveNowEvidence() {
  const params = new URLSearchParams(window.location.search);
  const surface = params.get('surface') || 'all';
  if (surface === 'page') return <LivePageEvidence />;
  if (surface === 'home') return <LiveNowStripView matches={LIVE_NOW_EVIDENCE_FEED} now={NOW} />;
  return (
    <>
      <LivePageEvidence />
      <p className="live-evidence-divider">Home · live strip</p>
      <LiveNowStripView matches={LIVE_NOW_EVIDENCE_FEED} now={NOW} />
    </>
  );
}
