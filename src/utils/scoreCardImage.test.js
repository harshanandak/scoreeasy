import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deriveTeamColours } from '../lib/teamColour';
import { paletteHex } from '../designs/design1-mono/theme/palette';
import { finishFromQuickResult } from '../designs/design1-mono/kit/finishModel';
import { renderScoreCardImage, scoreCardFilename } from './scoreCardImage';

const model = finishFromQuickResult({
  team1: 'North', team2: 'South', score1: 0, score2: 1,
  sets: [{ games1: 6, games2: 7, isTiebreak: true, tiebreakPoints1: 5, tiebreakPoints2: 7, completed: true }],
}, { kind: 'sets' });

describe('score card PNG', () => {
  let ctx, canvas, encode;
  beforeEach(() => {
    ctx = { fillRect: vi.fn(), fillText: vi.fn(), measureText: text => ({ width: text.length * 25 }) };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function () { canvas = this; return ctx; });
    encode = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,iVBORw0KGgo=');
    vi.stubGlobal('fetch', vi.fn(() => { throw new Error('network used'); }));
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('encodes a portrait PNG with the match colours, both scores, tiebreak, outcome and metadata', async () => {
    const paints = [];
    ctx.fillRect.mockImplementation(() => paints.push(ctx.fillStyle));
    const team1Colour = paletteHex.gold, team2Colour = paletteHex.action;
    const blob = renderScoreCardImage({ model, sportName: 'Tennis', team1Colour, team2Colour,
      venue: 'Court 2', date: '2026-12-05T12:00:00Z', meta: 'Single set' });
    expect([canvas.width, canvas.height]).toEqual([1080, 1350]);
    expect(encode).toHaveBeenCalledWith('image/png');
    expect(blob.type).toBe('image/png');
    expect(blob.size).toBe(8);
    const colours = deriveTeamColours(team1Colour, team2Colour);
    expect(paints).toEqual(expect.arrayContaining([colours.A.core, colours.B.core, paletteHex.gold]));
    const labels = ctx.fillText.mock.calls.map(([value]) => value);
    expect(labels).toEqual(expect.arrayContaining(['Tennis', 'Single set', 'North', '0', 'South', '1',
      'WINNER', 'Set 1', '6–7 (5–7)', 'Took the last set 7–6', 'Scored on Score Easy', expect.stringMatching(/2026.*Court 2/)]));
    expect(fetch).not.toHaveBeenCalled();
  });

  it('ellipsizes a long winning team name at 24px within the space beside the winner badge', () => {
    const name = 'Westfield University '.repeat(8).trim();
    const drawn = [];
    ctx.measureText = value => ({ width: Array.from(value).length * Number(/(\d+)px/.exec(ctx.font)[1]) / 2 });
    ctx.fillText.mockImplementation((...args) => drawn.push({ args, font: ctx.font, width: ctx.measureText(args[0]).width }));
    renderScoreCardImage({ model: { ...model, team2: { ...model.team2, name } } });

    const label = drawn.find(({ args }) => args[0].startsWith('Westfield'));
    expect(label.font).toContain('24px');
    expect(label.args).toHaveLength(3);
    expect(label.args[0]).toMatch(/…$/u);
    expect(name.startsWith(label.args[0].slice(0, -1))).toBe(true);
    expect(label.width).toBeLessThanOrEqual(640);
  });

  it.each(['Match drawn', 'Match tied', 'Match abandoned'])('prints %s without awarding a winner', headline => {
    renderScoreCardImage({ model: { ...model, outcome: 'none', winnerSide: null, headline } });
    const labels = ctx.fillText.mock.calls.map(([label]) => label);
    expect(labels).toContain(headline);
    expect(labels).not.toContain('WINNER');
  });

  it('keeps innings and margin as the engine recorded them', () => {
    renderScoreCardImage({ model: { ...model,
      team1: { name: 'North', score: '291/7d & 35/1', unit: 'innings' },
      team2: { name: 'South', score: '196/all & 128/all', unit: 'innings' },
      detail: 'Won by 9 wickets', chips: [],
    } });
    expect(ctx.fillText.mock.calls.map(([value]) => value)).toEqual(expect.arrayContaining([
      '291/7d & 35/1', '196/all & 128/all', 'innings', 'Won by 9 wickets',
    ]));
  });

  it('reports an unavailable canvas or encoder', () => {
    encode.mockReturnValue('data:,');
    expect(() => renderScoreCardImage({ model })).toThrow('PNG encoding failed');
    HTMLCanvasElement.prototype.getContext.mockReturnValue(null);
    expect(() => renderScoreCardImage({ model })).toThrow('Canvas is unavailable');
  });

  it('keeps Unicode team names and removes filename separators', () => {
    expect(scoreCardFilename({ team1: { name: 'தமிழ் / XI' }, team2: { name: '../?' } }))
      .toBe('தமிழ்-xi-vs-team-2-scoreeasy.png');
  });
});
