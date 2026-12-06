import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deriveTeamColours } from '../lib/teamColour';
import { paletteHex } from '../designs/design1-mono/theme/palette';
import { finishFromQuickResult } from '../designs/design1-mono/kit/finishModel';
import { renderScoreCardImage, scoreCardFilename } from './scoreCardImage';

const model = finishFromQuickResult({
  team1: 'North', team2: 'South', score1: 0, score2: 1,
  sets: [{ games1: 6, games2: 7, isTiebreak: true, tiebreakPoints1: 5, tiebreakPoints2: 7, completed: true }],
}, { kind: 'sets' });

// A canvas stand-in that accepts every call the renderer makes (gradients, paths, images)
// and records fills and text for assertions.
function makeCtx(record) {
  const gradient = { addColorStop: vi.fn() };
  const target = {
    canvas: { width: 0, height: 0 },
    fillStyle: null,
    strokeStyle: null,
    font: '',
    textAlign: '',
    textBaseline: '',
    globalAlpha: 1,
    filter: 'none',
    lineWidth: 1,
    measureText: (text) => {
      const size = Number(/(\d+)px/.exec(target.font)?.[1]) || 25;
      return { width: String(text).length * size / 2 };
    },
    fillRect: (...args) => record.fills.push({ kind: 'rect', style: target.fillStyle, args }),
    fillText: (text, x, y) => record.texts.push({ text, x, y, font: target.font, style: target.fillStyle }),
    createLinearGradient: (...args) => {
      record.gradients.push(args);
      return gradient;
    },
    createRadialGradient: (...args) => {
      record.gradients.push(args);
      return gradient;
    },
  };
  return new Proxy(target, {
    get(obj, prop) {
      if (prop in obj) return obj[prop];
      if (prop === 'filter') return 'none';
      // Any other canvas method (save, restore, clip, paths, drawImage, ...) is a no-op.
      return (...args) => {
        if (prop === 'fill') record.fills.push({ kind: 'path', style: obj.fillStyle, args });
        return undefined;
      };
    },
    set(obj, prop, value) {
      obj[prop] = value;
      return true;
    },
  });
}

describe('score card PNG', () => {
  let record;
  let canvas;
  beforeEach(() => {
    record = { fills: [], texts: [], gradients: [] };
    canvas = null;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function () {
      canvas = this;
      return makeCtx(record);
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,iVBORw0KGgo=');
    vi.stubGlobal('fetch', vi.fn(() => { throw new Error('network used'); }));
    globalThis.document.fonts = { load: vi.fn(async () => []) };
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('truncates a single-word team name too wide for the card instead of drawing it under the score', async () => {
    // Quick-match names allow 50 characters; one unbroken 50-character word.
    const longWord = 'Supercalifragilisticexpialidociousteamnamewithmore';
    const longModel = finishFromQuickResult({
      team1: longWord, team2: 'South', score1: 1, score2: 0,
      sets: [{ games1: 7, games2: 6, isTiebreak: true, tiebreakPoints1: 7, tiebreakPoints2: 5, completed: true }],
    }, { kind: 'sets' });
    await renderScoreCardImage({ model: longModel, sportId: 'tennis', sportName: 'Tennis', date: '2026-12-05T12:00:00Z' });
    const drawn = record.texts.map(({ text }) => String(text));
    expect(drawn).not.toContain(longWord);
    const truncated = drawn.find((t) => t.endsWith('...') && longWord.startsWith(t.slice(0, -3)));
    expect(truncated).toBeDefined();
    expect(truncated.length).toBeLessThan(longWord.length);
  });

  it('encodes a 1080x1350 portrait card from the Finish model with engine colours and real type', async () => {
    const team1Colour = paletteHex.gold;
    const team2Colour = paletteHex.action;
    const blob = await renderScoreCardImage({ model, sportId: 'tennis', sportName: 'Tennis', team1Colour, team2Colour,
      venue: 'Court 2', date: '2026-12-05T12:00:00Z', meta: 'Single set' });
    expect([canvas.width, canvas.height]).toEqual([1080, 1350]);
    expect(HTMLCanvasElement.prototype.toDataURL).toHaveBeenCalledWith('image/png');
    expect(blob.type).toBe('image/png');
    expect(blob.size).toBe(8);
    const colours = deriveTeamColours(team1Colour, team2Colour);
    expect(record.fills.map((f) => f.style)).toEqual(expect.arrayContaining([
      colours.A.core, colours.B.core, paletteHex.gold, paletteHex.surface,
    ]));
    // The sport badge and both team cards paint engine gradients, never flat fills.
    expect(record.gradients.length).toBeGreaterThan(0);
    const labels = record.texts.map(({ text }) => text);
    expect(labels).toEqual(expect.arrayContaining(['Full time', 'Tennis · Single set', 'North', 'South',
      'WINNER', 'Set 1', '6–7 (5–7)', 'Score Easy', expect.stringMatching(/2026.*Court 2/)]));
    expect(labels.some((text) => String(text).includes('Took the last set 7–6'))).toBe(true);
    // The display, sans and numeral faces all load before the first paint.
    const specs = globalThis.document.fonts.load.mock.calls.map(([spec]) => spec);
    expect(specs.join(' ')).toMatch(/Bricolage Grotesque/);
    expect(specs.join(' ')).toMatch(/Figtree/);
    expect(specs.join(' ')).toMatch(/Barlow Condensed/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('floors an unbreakable team name at the minimum size instead of clipping it', async () => {
    const name = `W${'estfield'.repeat(12)}`;
    await renderScoreCardImage({ model: { ...model, team2: { ...model.team2, name } } });
    const drawn = record.texts.find(({ text }) => String(text).startsWith('Westfield'));
    expect(drawn).toBeDefined();
    expect(drawn.text).toBe(name);
    expect(drawn.font).toContain('34px');
  });

  it.each(['Match drawn', 'Match tied', 'Match abandoned'])('prints %s without awarding a winner', async (headline) => {
    await renderScoreCardImage({ model: { ...model, outcome: 'none', winnerSide: null, headline } });
    const labels = record.texts.map(({ text }) => text);
    expect(labels).toContain(headline);
    expect(labels).not.toContain('WINNER');
  });

  it('keeps innings and margin as the engine recorded them', async () => {
    await renderScoreCardImage({ model: { ...model,
      team1: { name: 'North', score: '291/7d & 35/1', unit: 'innings' },
      team2: { name: 'South', score: '196/all & 128/all', unit: 'innings' },
      detail: 'Won by 9 wickets', chips: [],
    } });
    const labels = record.texts.map(({ text }) => text);
    expect(labels).toEqual(expect.arrayContaining(['291/7d & 35/1', '196/all & 128/all', 'innings']));
    expect(labels.some((text) => String(text).includes('Won by 9 wickets'))).toBe(true);
  });

  it('reports an unavailable canvas or encoder', async () => {
    HTMLCanvasElement.prototype.toDataURL.mockReturnValue('data:,');
    await expect(renderScoreCardImage({ model })).rejects.toThrow('PNG encoding failed');
    HTMLCanvasElement.prototype.getContext.mockReturnValue(null);
    await expect(renderScoreCardImage({ model })).rejects.toThrow('Canvas is unavailable');
  });

  it('keeps Unicode team names and removes filename separators', () => {
    expect(scoreCardFilename({ team1: { name: 'தமிழ் / XI' }, team2: { name: '../?' } }))
      .toBe('தமிழ்-xi-vs-team-2-scoreeasy.png');
  });
});
