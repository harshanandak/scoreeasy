import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { isNativeMobile } from '../../../mobile/platform';
import { saveNativeScoreCard } from '../../../mobile/saveScoreCard';
import { renderScoreCardImage } from '../../../utils/scoreCardImage';
import ShareScoreCardButton from './ShareScoreCardButton';

vi.mock('../../../mobile/platform', () => ({ isNativeMobile: vi.fn() }));
vi.mock('../../../mobile/saveScoreCard', () => ({ saveNativeScoreCard: vi.fn() }));
vi.mock('../../../utils/scoreCardImage', async (original) => ({ ...await original(), renderScoreCardImage: vi.fn() }));

const card = { model: { team1: { name: 'North' }, team2: { name: 'South' } } };
const filename = 'north-vs-south-scoreeasy.png';
const png = new Blob(['score'], { type: 'image/png' });
let downloads;
function tap() { fireEvent.click(screen.getByRole('button', { name: 'Share result' })); }
beforeEach(() => {
  vi.stubGlobal('navigator', Object.create(navigator, {
    share: { value: vi.fn().mockResolvedValue(undefined), configurable: true },
    canShare: { value: vi.fn().mockReturnValue(true), configurable: true },
  }));
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = vi.fn(() => 'blob:scorecard');
    static revokeObjectURL = vi.fn();
  });
  downloads = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
    expect(this.isConnected).toBe(true);
    downloads.push([this.download, this.href]);
  });
  isNativeMobile.mockReturnValue(false);
  renderScoreCardImage.mockReturnValue(png);
  render(<ShareScoreCardButton card={card} />);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it('opens file sharing from the tap and blocks duplicate requests while it is open', async () => {
  let complete;
  navigator.share.mockImplementation(() => new Promise(done => { complete = done; }));
  tap();
  expect(navigator.canShare.mock.calls[0][0].files[0]).toMatchObject({ name: filename, type: 'image/png', size: png.size });
  expect(navigator.share.mock.calls[0][0].files).toEqual(navigator.canShare.mock.calls[0][0].files);
  expect(screen.getByRole('button')).toBeDisabled();
  tap();
  expect(renderScoreCardImage).toHaveBeenCalledOnce();
  await act(async () => complete());
  expect(screen.getByRole('status')).toHaveTextContent('Score card shared.');
  expect(screen.getByRole('button')).toBeEnabled();
  expect(downloads).toEqual([]);
});

it.each(['missing share', 'no file support', 'denied', 'capability check threw'])('downloads a named PNG when %s', async reason => {
  vi.useFakeTimers();
  if (reason === 'missing share') Object.defineProperty(navigator, 'share', { value: undefined });
  if (reason === 'no file support') navigator.canShare.mockReturnValue(false);
  if (reason === 'denied') navigator.share.mockRejectedValue(new DOMException('denied', 'NotAllowedError'));
  if (reason === 'capability check threw') navigator.canShare.mockImplementation(() => { throw new Error('unavailable'); });
  await act(async () => tap());
  expect(downloads).toEqual([[filename, 'blob:scorecard']]);
  expect(URL.createObjectURL).toHaveBeenCalledWith(png);
  expect(document.querySelector('a[download]')).toBeNull();
  expect(screen.getByRole('status')).toHaveTextContent('download started');
  vi.runAllTimers();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:scorecard');
});

it('respects cancellation without saving a file', async () => {
  navigator.share.mockRejectedValue(new DOMException('dismissed', 'AbortError'));
  await act(async () => tap());
  expect(screen.getByRole('status')).toHaveTextContent('Sharing cancelled.');
  expect(downloads).toEqual([]);
});

it.each([[true, 'Score card saved.'], [false, 'Saving cancelled.']])('uses the Capacitor save picker (saved %s)', async (saved, message) => {
  isNativeMobile.mockReturnValue(true);
  navigator.canShare.mockReturnValue(false);
  saveNativeScoreCard.mockResolvedValue({ saved });
  await act(async () => tap());
  expect(saveNativeScoreCard).toHaveBeenCalledWith(png, filename);
  expect(screen.getByRole('status')).toHaveTextContent(message);
  expect(downloads).toEqual([]);
});

it('reports a render failure and allows another attempt', async () => {
  renderScoreCardImage.mockImplementationOnce(() => { throw new Error('canvas'); });
  tap();
  expect(screen.getByRole('status')).toHaveTextContent('Try again.');
  await act(async () => tap());
  expect(screen.getByRole('status')).toHaveTextContent('Score card shared.');
});
