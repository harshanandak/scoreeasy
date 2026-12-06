import { render, screen, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import LiveStatusPill from './LiveStatusPill';

afterEach(cleanup);

describe('LiveStatusPill', () => {
  it('uses the green dotted pill only for Live', () => {
    const { container } = render(<LiveStatusPill status="Live" />);
    expect(screen.getByText('Live')).toHaveClass('kit-live-status', 'kw-status');
    expect(container.querySelector('.kit-live-status i')).toBeInTheDocument();
  });

  it.each(['Paused', 'Final'])('uses the neutral pill for %s', (status) => {
    const { container } = render(<LiveStatusPill status={status} />);
    expect(screen.getByText(status)).toHaveClass('kit-live-paused', 'kw-status');
    expect(container.querySelector('.kit-live-status')).toBeNull();
    expect(container.querySelector('i')).toBeNull();
  });
});
