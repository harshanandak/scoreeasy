import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { isNativeMobile } from '../../../mobile/platform';
import { saveNativeScoreCard } from '../../../mobile/saveScoreCard';
import { renderScoreCardImage } from '../../../utils/scoreCardImage';
import MonoSheet from './MonoSheet';
import ShareScoreCardButton from './ShareScoreCardButton';

vi.mock('../../../mobile/platform', () => ({ isNativeMobile: vi.fn() }));
vi.mock('../../../mobile/saveScoreCard', () => ({ saveNativeScoreCard: vi.fn() }));
vi.mock('../../../utils/scoreCardImage', async (original) => ({ ...(await original()), renderScoreCardImage: vi.fn() }));

const card = { model: { team1: { name: 'North' }, team2: { name: 'South' } } };
const filename = 'north-vs-south-scoreeasy.png';
const png = new Blob(['score'], { type: 'image/png' });

function openSheet() {
  fireEvent.click(screen.getByRole('button', { name: 'Share score card' }));
}

beforeEach(() => {
  vi.stubGlobal('navigator', Object.create(navigator, {
    share: { value: vi.fn().mockResolvedValue(undefined), configurable: true },
    canShare: { value: vi.fn().mockReturnValue(true), configurable: true },
  }));
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = vi.fn(() => 'blob:scorecard');
    static revokeObjectURL = vi.fn(() => {});
  });
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
    configurable: true,
  });
  document.execCommand = vi.fn(() => true);
  isNativeMobile.mockReturnValue(false);
  renderScoreCardImage.mockResolvedValue(png);
  render(<ShareScoreCardButton card={card} />);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it('renders the PNG once when the sheet opens and shares it synchronously on tap', async () => {
  openSheet();
  expect(screen.getByRole('dialog', { name: 'Share score card' })).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Preparing');
  await waitFor(() => expect(renderScoreCardImage).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.getByRole('img', { name: /preview/i })).toHaveAttribute('src', 'blob:scorecard'));

  fireEvent.click(screen.getByRole('button', { name: 'Share image' }));
  // The blob rendered at open time, so file sharing stays inside the tap's activation.
  expect(renderScoreCardImage).toHaveBeenCalledTimes(1);
  expect(navigator.canShare.mock.calls[0][0].files[0]).toMatchObject({ name: filename, type: 'image/png', size: png.size });
  expect(navigator.share.mock.calls[0][0].files).toEqual(navigator.canShare.mock.calls[0][0].files);
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Score card shared.'));
  expect(renderScoreCardImage).toHaveBeenCalledTimes(1);
});

it('downloads a named PNG when file sharing is unavailable', async () => {
  navigator.canShare.mockReturnValue(false);
  const downloads = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
    expect(this.isConnected).toBe(true);
    downloads.push([this.download, this.href]);
  });
  openSheet();
  fireEvent.click(await screen.findByRole('button', { name: 'Save PNG' }));
  expect(downloads).toEqual([[filename, 'blob:scorecard']]);
  expect(document.querySelector('a[download]')).toBeNull();
  expect(screen.getByRole('status')).toHaveTextContent('download started');
});

it('respects cancellation without saving a file', async () => {
  navigator.share.mockRejectedValue(new DOMException('dismissed', 'AbortError'));
  openSheet();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save PNG' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Share image' }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Sharing cancelled.'));
});

it.each([[true, 'Score card saved.'], [false, 'Saving cancelled.']])('uses the Capacitor save picker (saved %s)', async (saved, message) => {
  isNativeMobile.mockReturnValue(true);
  navigator.canShare.mockReturnValue(false);
  saveNativeScoreCard.mockResolvedValue({ saved });
  openSheet();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save PNG' })).toBeEnabled());
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Save PNG' }));
  });
  expect(saveNativeScoreCard).toHaveBeenCalledWith(png, filename);
  expect(screen.getByRole('status')).toHaveTextContent(message);
});

it('copies the result text', async () => {
  openSheet();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save PNG' })).toBeEnabled());
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Copy text' }));
  });
  expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining('North'));
  expect(screen.getByRole('status')).toHaveTextContent('Result copied.');
});

it('reports a render failure and succeeds on reopen', async () => {
  renderScoreCardImage.mockRejectedValueOnce(new Error('canvas'));
  openSheet();
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Try again.'));
  // Without a blob the share and save actions stay disabled, never a dead tap.
  expect(screen.getByRole('button', { name: 'Share image' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Save PNG' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  openSheet();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save PNG' })).toBeEnabled());
  expect(renderScoreCardImage).toHaveBeenCalledTimes(2);
  expect(screen.getByRole('status')).toHaveTextContent('1080');
});

it('joins the modal stack: Escape closes only the share above History details', async () => {
  cleanup();
  render(
    <MonoSheet open onClose={vi.fn()} title="Match details">
      <button type="button">View result</button>
      <ShareScoreCardButton card={card} />
    </MonoSheet>,
  );
  const trigger = screen.getByRole('button', { name: 'Share score card' });
  trigger.focus();
  fireEvent.click(trigger);
  const share = await screen.findByRole('dialog', { name: 'Share score card' });
  expect(screen.getByRole('dialog', { name: 'Match details' })).toBeInTheDocument();
  // The share mounted last, so it is the topmost modal surface.
  const surfaces = [...document.querySelectorAll('.mono-sheet')];
  expect(surfaces[surfaces.length - 1]).toBe(share);

  fireEvent.keyDown(globalThis, { key: 'Escape' });
  // Only the topmost sheet closes; the details sheet underneath stays open.
  expect(screen.queryByRole('dialog', { name: 'Share score card' })).toBeNull();
  expect(screen.getByRole('dialog', { name: 'Match details' })).toBeInTheDocument();
  // Focus returns to the trigger that opened the share.
  expect(document.activeElement).toBe(trigger);
});

it('traps Tab inside the share sheet', async () => {
  cleanup();
  render(<ShareScoreCardButton card={card} />);
  const trigger = screen.getByRole('button', { name: 'Share score card' });
  trigger.focus();
  fireEvent.click(trigger);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save PNG' })).toBeEnabled());
  const share = screen.getByRole('dialog', { name: 'Share score card' });
  const controls = within(share).getAllByRole('button').filter((button) => !button.disabled);
  const first = controls[0];
  const last = controls[controls.length - 1];
  last.focus();
  fireEvent.keyDown(last, { key: 'Tab' });
  expect(document.activeElement).toBe(first);
  first.focus();
  fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
  expect(document.activeElement).toBe(last);
});

it('returns focus to the Share trigger on close even though iOS taps never focus it (#315)', async () => {
  const trigger = screen.getByRole('button', { name: 'Share score card' });
  // iOS Safari does not focus a tapped <button>, so activeElement is body here.
  expect(document.activeElement).toBe(document.body);
  fireEvent.click(trigger);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save PNG' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Share score card' })).toBeNull());
  expect(document.activeElement).toBe(trigger);
});
