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

describe('KabaddiWatch status pill', () => {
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
