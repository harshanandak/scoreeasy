import { expect, it, vi } from 'vitest';
import { saveNativeScoreCard } from './saveScoreCard';

const { save } = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock('@capacitor/core', () => ({ registerPlugin: () => ({ save }) }));

it('sends the original PNG bytes and filename to the native document picker', async () => {
  save.mockResolvedValue({ saved: true });
  const png = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], { type: 'image/png' });
  await expect(saveNativeScoreCard(png, 'college-final.png')).resolves.toEqual({ saved: true });
  expect(save).toHaveBeenCalledWith({ data: 'iVBORw0KGgo=', filename: 'college-final.png' });
});
