import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import KabaddiWatch from './KabaddiWatch';
import { applyRaid, createKabaddiState, finish, startHalf, timeUp } from '../../../utils/kabaddiEngine';
import { resolveKabaddiRules } from '../../../utils/kabaddiRules';

function targetFinishedMatch(resultType) {
  const rules = { ...resolveKabaddiRules('quick'), end: { kind: 'target', points: 1 } };
  const started = startHalf(createKabaddiState({ presetId: 'custom', rules, names: ['Reds', 'Blues'] }));
  const reviewed = applyRaid(started, { id: 'r-0', type: 'touch', count: 1 });
  return { state: finish(reviewed), rosters: [[], []], resultType };
}

function liveMatch() {
  const rules = resolveKabaddiRules('standard');
  const state = startHalf(createKabaddiState({ presetId: 'custom', rules, names: ['Reds', 'Blues'] }), { atMs: 0 });
  return { state, rosters: [[], []] };
}

describe('KabaddiWatch status pill', () => {
  it('shows Live while the connection is healthy', () => {
    const { container } = render(<KabaddiWatch match={liveMatch()} now={1000} />);
    expect(container.querySelector('.kw-status')).toHaveTextContent('Live');
  });

  it.each([
    ['offline', 'Offline'],
    ['reconnecting', 'Reconnecting'],
  ])('shows %s instead of green Live when the connection drops (#317)', (connectionStatus, word) => {
    const { container } = render(<KabaddiWatch match={liveMatch()} now={1000} connectionStatus={connectionStatus} />);
    expect(container.querySelector('.kw-status')).toHaveTextContent(word);
    expect(container.querySelector('.kw-top')).not.toHaveTextContent('Live');
  });

  it('keeps Final when the connection drops on a finished match (#317)', () => {
    const { container } = render(<KabaddiWatch match={targetFinishedMatch()} now={1000} connectionStatus="offline" />);
    expect(container.querySelector('.kw-status')).toHaveTextContent('Final');
    expect(container.querySelector('.kw-status')).not.toHaveTextContent('Offline');
  });

  it('shows No result rather than Final for an abandoned match', () => {
    const { container } = render(<KabaddiWatch match={targetFinishedMatch('abandoned')} now={1000} />);
    expect(container.querySelector('.kw-top')).toHaveTextContent('No result');
    expect(container.querySelector('.kw-top')).not.toHaveTextContent('Final');
    expect(container.querySelector('.kw-result')).not.toHaveTextContent('Final');
    expect(container.querySelector('.kw-result')).toHaveTextContent(/Score 1–0/);
  });

  it('uses the shared Paused word at half time while the strip notch keeps HT', () => {
    const rules = resolveKabaddiRules('standard');
    const state = timeUp(startHalf(createKabaddiState({ presetId: 'custom', rules, names: ['Reds', 'Blues'] }), { atMs: 0 }), { atMs: rules.end.halfMs });
    const { container } = render(<KabaddiWatch match={{ state, rosters: [[], []] }} now={rules.end.halfMs} />);
    expect(container.querySelector('.kw-top')).toHaveTextContent('Paused');
    expect(container.querySelector('.kw-period')).toHaveTextContent('HT');
  });
});
