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

  it('floors an unbreakable team name at the minimum size, then truncates it to the column', async () => {
    const name = `W${'estfield'.repeat(12)}`;
    await renderScoreCardImage({ model: { ...model, team2: { ...model.team2, name } } });
    const drawn = record.texts.find(({ text }) => String(text).startsWith('Westfield'));
    expect(drawn).toBeDefined();
    expect(drawn.font).toContain('34px');
    // Drawn whole it would run under the score and off the card.
    expect(drawn.text.endsWith('...')).toBe(true);
    expect(name.startsWith(drawn.text.slice(0, -3))).toBe(true);
    expect(drawn.text.length).toBeLessThan(name.length);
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

  it('shrinks an over-wide score past the old floor so the name keeps a legible width (#315)', async () => {
    const score = '211/3 & 187/9 & 96/2dddd';
    await renderScoreCardImage({ model: { ...model,
      team1: { name: 'Northfield Wanderers', score, unit: null },
      team2: { name: 'South', score: '1', unit: null },
    } });
    const widthOf = ({ text, font }) => String(text).length * (Number(/(\d+)px/.exec(font)?.[1]) || 0) / 2;
    const scoreDraw = record.texts.find(({ text }) => text === score);
    expect(scoreDraw).toBeDefined();
    // The old loop stopped at 56px and left the name almost no room.
    expect(Number(/(\d+)px/.exec(scoreDraw.font)?.[1])).toBeLessThan(56);
    const scoreLeft = scoreDraw.x - widthOf(scoreDraw);
    const nameLines = record.texts.filter(({ text }) =>
      ['Northfield Wanderers', 'Northfield', 'Wanderers'].includes(text));
    expect(nameLines.length).toBeGreaterThan(0);
    for (const line of nameLines) {
      expect(line.x + widthOf(line)).toBeLessThanOrEqual(scoreLeft - 36);
    }
  });
});
