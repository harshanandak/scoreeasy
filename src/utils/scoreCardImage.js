import { deriveTeamColours } from '../lib/teamColour';
import { paletteHex as kit } from '../designs/design1-mono/theme/palette';

// Use the same FinishModel as the board. Drawing a card must never decide a sport rule.
export function renderScoreCardImage({ model, sportName, meta, date, venue, team1Colour, team2Colour }) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable.');
  const colours = deriveTeamColours(team1Colour, team2Colour);
  const rect = (x, y, w, h, colour) => {
    ctx.fillStyle = colour;
    ctx.fillRect(x, y, w, h);
  };
  function text(value, x, y, size, colour, width = 936, weight = 700) {
    if (!value) return;
    ctx.fillStyle = colour;
    ctx.font = `${weight} ${size}px system-ui, sans-serif`;
    const measured = ctx.measureText(value).width;
    let label = value;
    if (measured > width) {
      ctx.font = `${weight} ${Math.max(24, Math.floor(size * width / measured))}px system-ui, sans-serif`;
      if (ctx.measureText(value).width > width) {
        if (ctx.measureText('…').width > width) return;
        let prefix = '';
        for (const character of value) {
          const next = prefix + character;
          if (ctx.measureText(next + '…').width > width) break;
          prefix = next;
        }
        label = prefix + '…';
      }
    }
    ctx.fillText(label, x, y);
  }

  rect(0, 0, 1080, 1350, kit.canvas);
  rect(72, 72, 80, 12, kit.action);
  text(sportName, 72, 147, 42, kit.inkSoft);
  text('Final score', 68, 252, 100, kit.ink);
  text(meta, 72, 308, 33, kit.inkSoft);

  for (const [side, team, colour, top] of [
    ['team1', model.team1, colours.A, 355],
    ['team2', model.team2, colours.B, 651],
  ]) {
    rect(72, top, 936, 280, colour.core);
    const won = model.outcome === 'win' && model.winnerSide === side;
    text(team.name, 106, top + 80, 54, colour.on, won ? 640 : 864);
    if (won) {
      rect(782, top + 29, 192, 62, kit.gold);
      text('WINNER', 803, top + 71, 34, kit.onGold, 154);
    }
    text(String(team.score), 102, top + 211, 135, colour.on, 864, 800);
    text(team.unit, 106, top + 255, 32, colour.on);
  }
  text(model.outcome === 'win' ? model.detail : model.headline, 72, 1015, 46, kit.ink);

  const chips = model.chips;
  const columns = Math.max(1, Math.ceil(chips.length / 2));
  const cellWidth = 936 / columns;
  chips.forEach((chip, i) => {
    const x = 72 + (i % columns) * cellWidth;
    const y = 1072 + Math.floor(i / columns) * 82;
    text(chip.label, x, y, 24, kit.inkMuted, cellWidth - 12);
    text(chip.score, x, y + 39, 37, kit.ink, cellWidth - 12);
  });

  rect(72, 1225, 936, 2, kit.inkMuted);
  const played = date ? new Date(date) : null;
  const dateLabel = played && Number.isFinite(played.getTime()) ? played.toLocaleDateString(undefined, { dateStyle: 'medium' }) : '';
  text([dateLabel, venue].filter(Boolean).join(' · '), 72, 1270, 27, kit.inkSoft);
  text('Scored on Score Easy', 72, 1314, 30, kit.inkMuted);

  // Keep file sharing within the tap's user activation, including on WebKit.
  const data = canvas.toDataURL('image/png');
  if (!data.startsWith('data:image/png;base64,')) throw new Error('PNG encoding failed.');
  const bytes = Uint8Array.from(atob(data.slice(data.indexOf(',') + 1)), c => c.charCodeAt(0));
  return new Blob([bytes], { type: 'image/png' });
}

export function scoreCardFilename(model) {
  const slug = (name, fallback) => Array.from(name.normalize('NFC').toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '')).slice(0, 28).join('') || fallback;
  return `${slug(model.team1.name, 'team-1')}-vs-${slug(model.team2.name, 'team-2')}-scoreeasy.png`;
}
