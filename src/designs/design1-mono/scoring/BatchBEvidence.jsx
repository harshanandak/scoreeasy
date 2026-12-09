// Internal evidence harness for the Batch B chrome/finish/cricket fixes (#301-#315):
// renders the REAL TeamSetsBoard (More sheet + rules summary, #303) and the REAL
// KitFinish screen with long Test-cricket scores (#315) at phone viewports.
// Internal routes only (SHOW_INTERNAL_ROUTES), like WatchEvidence/LiveNowEvidence.
import KitFinish from '../kit/KitFinish';
import TeamSetsBoard from './TeamSetsBoard';
import { useTeamColours } from './useTeamColours';

const noop = () => {};

function OptionsSurface() {
  const colourStyle = useTeamColours(undefined, undefined, 'volleyball');
  return (
    <TeamSetsBoard
      title="Chennai v Kochi"
      subtitle="Volleyball · 25 points to win · Win by 2"
      colourStyle={colourStyle}
      halves={[
        { team: 1, key: 'a', name: 'Chennai', score: 18, serving: true },
        { team: 2, key: 'b', name: 'Kochi', score: 16, serving: false },
      ]}
      progressLabel="Set 3"
      progressValue="1 – 1"
      canUndo
      undoHint="back to 17–16"
      onUndo={noop}
      onPoint={noop}
      onSwap={noop}
      onCorrect={noop}
      onDiscard={noop}
      onFinish={noop}
      setHistory={[{ label: 'Set 1', left: 25, right: 21, winnerKey: 'a', winnerName: 'Chennai' }]}
      lastLine="Chennai 18–16 Kochi"
    />
  );
}

const TEST_MODEL = {
  outcome: 'win',
  winnerSide: 'team1',
  headline: 'Chennai',
  detail: 'Won by 10 runs',
  team1: { name: 'Chennai', score: '210/all & 150/all', unit: 'innings' },
  team2: { name: 'Kochi', score: '190/all & 120/all', unit: 'innings' },
  chips: [
    { key: 'inn-1', side: 'team1', label: '1st innings', score: '210/all' },
    { key: 'inn-2', side: 'team2', label: '2nd innings', score: '190/all' },
  ],
  ariaSummary: 'Chennai 210/all and 150/all, Kochi 190/all and 120/all. Chennai won by 10 runs.',
};

function FinishSurface() {
  return (
    <KitFinish
      model={TEST_MODEL}
      sportId="cricket"
      sportName="Cricket"
      meta="Test · Day 5"
      reduceMotion
    />
  );
}

export default function BatchBEvidence() {
  const params = new URLSearchParams(window.location.search);
  return params.get('surface') === 'finish' ? <FinishSurface /> : <OptionsSurface />;
}
