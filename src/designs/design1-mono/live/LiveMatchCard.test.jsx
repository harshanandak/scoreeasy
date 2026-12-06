import { render, screen, cleanup } from '@testing-library/react';
import { afterEach, describe, it, expect } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import LiveMatchCard from './LiveMatchCard';

afterEach(cleanup);

const item = {
  token: 'TOK1',
  sport: 'volleyball',
  scorecardKind: 'volleyball',
  pointsA: 18,
  pointsB: 16,
  setsA: 1,
  setsB: 1,
  periodLabel: 'Set 3',
  lastEventAt: 88000,
  teamA: { name: 'Reds' },
  teamB: { name: 'Blues' },
};

describe('LiveMatchCard compatibility export', () => {
  it('renders the shared kit live row, not the legacy live-card look', () => {
    const { container } = render(<MemoryRouter><LiveMatchCard item={item} now={100000} /></MemoryRouter>);
    const row = screen.getByRole('link', { name: /Reds versus Blues/ });
    expect(row).toHaveClass('kit-live-row');
    expect(container.querySelector('.live-card')).toBeNull();
    expect(container.querySelector('.live-card-badge')).toBeNull();
  });
});
