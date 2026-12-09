import { deriveIdentityColour, deriveTeamColours } from '../lib/teamColour';
import { paletteHex as kit } from '../designs/design1-mono/theme/palette';
import { getSportById } from '../models/sportRegistry';

// Kit Craft share card (2026-12-06): a 1080 x 1350 light card drawn from the same FinishModel
// the Finish screen shows. It never decides a sport rule: names, scores, detail and chips arrive
// already built; team and sport colours come from the engine via deriveTeamColours and
// deriveIdentityColour. Neutrals come from palette.js, never literals.
//
// Drawing uses only opaque palette/engine colours plus canvas globalAlpha for washes, so the
// source carries no raw colour literals (palette.test.js ratchet).

const W = 1080;
const H = 1350;
const PAD = 72;
const CW = W - PAD * 2;

const FONT = {
  sans: 'Figtree, system-ui, sans-serif',
  disp: "'Bricolage Grotesque', Figtree, system-ui, sans-serif",
  num: "'Barlow Condensed', Figtree, system-ui, sans-serif",
};

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// CSS linear-gradient(deg, stops) for a box: same gradient line length as the browser uses.
function cssLinear(ctx, x, y, w, h, deg, stops) {
  const a = (deg * Math.PI) / 180;
  const dx = Math.sin(a);
  const dy = -Math.cos(a);
  const len = Math.abs(w * dx) + Math.abs(h * dy);
  const cx = x + w / 2;
  const cy = y + h / 2;
  const g = ctx.createLinearGradient(cx - (dx * len) / 2, cy - (dy * len) / 2, cx + (dx * len) / 2, cy + (dy * len) / 2);
  stops.forEach(([at, colour]) => g.addColorStop(at, colour));
  return g;
}

// A soft sport-colour wash fading into the card background: an opaque gradient drawn at low
// alpha, so no translucent colour string is needed.
function glow(ctx, cx, cy, rx, ry, colour, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.scale(rx, ry);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, colour);
  g.addColorStop(1, kit.canvas);
  ctx.fillStyle = g;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

function softShadow(ctx, x, y, w, h, r, colour, alpha, blur, dy) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.filter = 'blur(' + blur + 'px)';
  ctx.fillStyle = colour;
  rr(ctx, x, y + dy, w, h, r);
  ctx.fill();
  ctx.restore();
}

function font(weight, size, family) {
  return weight + ' ' + Math.round(size) + 'px ' + family;
}

// One line, shrunk until it fits; never clipped, never ellipsised unless it still cannot fit at min.
function fitLine(ctx, text, x, y, weight, size, family, maxW, align, colour, min) {
  let s = size;
  ctx.font = font(weight, s, family);
  while (ctx.measureText(text).width > maxW && s > (min || 24)) {
    s -= 1;
    ctx.font = font(weight, s, family);
  }
  let label = text;
  if (ctx.measureText(label).width > maxW) {
    while (label.length > 1 && ctx.measureText(label + '...').width > maxW) label = label.slice(0, -1);
    label += '...';
  }
  ctx.textAlign = align || 'left';
  ctx.fillStyle = colour;
  ctx.fillText(label, x, y);
  return s;
}

// Up to two lines, words kept whole; the size drops until the longest word and the wrap both fit.
function wrapName(ctx, text, weight, size, family, maxW) {
  for (let s = size; s >= Math.round(size * 0.78); s -= 2) {
    ctx.font = font(weight, s, family);
    if (ctx.measureText(text).width <= maxW) return { lines: [String(text)], size: s };
  }
  for (let s = size; s >= 34; s -= 2) {
    ctx.font = font(weight, s, family);
    const words = String(text).split(/\s+/);
    const lines = [];
    let line = '';
    for (const word of words) {
      const next = line ? line + ' ' + word : word;
      if (ctx.measureText(next).width <= maxW || !line) line = next;
      else { lines.push(line); line = word; }
    }
    lines.push(line);
    if (lines.length <= 2 && lines.every((l) => ctx.measureText(l).width <= maxW)) return { lines, size: s };
  }
  // Still too wide at the floor (one very long word): truncate rather than run into the score.
  ctx.font = font(weight, 34, family);
  let label = String(text);
  if (ctx.measureText(label).width > maxW) {
    while (label.length > 1 && ctx.measureText(label + '...').width > maxW) label = label.slice(0, -1);
    label += '...';
  }
  return { lines: [label], size: 34 };
}

// Sport doodles: bold single-colour silhouettes in the passed engine on-colour, drawn in a
// 24 x 24 box like the app badge marks.
const ICONS = {
  cricket(ctx, colour) {
    ctx.fillStyle = colour;
    ['M9.3 7L11.5 7L11.5 21.4L9.3 21.4zM12.8 7L15 7L15 21.4L12.8 21.4zM16.3 7L18.5 7L18.5 21.4L16.3 21.4z',
      'M9.6 4.2L13.5 4.2L13.5 5.8L9.6 5.8zM14.3 4.2L18.2 4.2L18.2 5.8L14.3 5.8z'].forEach((d) => ctx.fill(new Path2D(d)));
    ctx.fill(new Path2D('M1.5 17.6a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0zM2.71 19.21A3.33 3.33 0 0 1 7.29 15.99A9.33 9.33 0 0 0 2.71 19.21z'), 'evenodd');
  },
  volleyball(ctx, colour, px) {
    const off = document.createElement('canvas');
    off.width = px;
    off.height = px;
    const o = off.getContext('2d');
    if (!o) return null;
    o.scale(px / 24, px / 24);
    o.fillStyle = colour;
    o.beginPath();
    o.arc(12, 12, 10, 0, Math.PI * 2);
    o.fill();
    o.globalCompositeOperation = 'destination-out';
    o.lineWidth = 1.8;
    o.lineCap = 'round';
    o.lineJoin = 'round';
    ['M11.1 7.1a16.55 16.55 0 0 1 10.9 4', 'M12 12a12.6 12.6 0 0 1-8.7 5', 'M16.8 13.6a16.55 16.55 0 0 1-9 7.5',
      'M20.7 17a12.8 12.8 0 0 0-8.7-5 13.3 13.3 0 0 1 0-10', 'M6.3 3.8a16.55 16.55 0 0 0 1.9 11.5']
      .forEach((d) => o.stroke(new Path2D(d)));
    return off;
  },
  kabaddi(ctx, colour) {
    ctx.fillStyle = colour;
    [[17, 2, 1.9, 4.2], [17, 7.4, 1.9, 3], [17, 17.6, 1.9, 4.4]].forEach(([x, y, w, h]) => {
      rr(ctx, x, y, w, h, 0.95);
      ctx.fill();
    });
    ctx.beginPath();
    ctx.arc(12.4, 6.2, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = colour;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    [['M10.6 10.8L6.4 14.4', 4.2], ['M10.6 10.8L20.6 12.6', 3.2], ['M6.4 14.4L11.6 17L12 21.8', 3.6], ['M6.4 14.4L3.8 18.2L2.2 21.8', 3.4]]
      .forEach(([d, w]) => {
        ctx.lineWidth = w;
        ctx.stroke(new Path2D(d));
      });
  },
  tennis(ctx, colour) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(12, 12, 9.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(5, 5.5);
    ctx.bezierCurveTo(10, 9, 10, 15, 5, 18.5);
    ctx.moveTo(19, 5.5);
    ctx.bezierCurveTo(14, 9, 14, 15, 19, 18.5);
    ctx.stroke();
  },
  badminton(ctx, colour) {
    ctx.strokeStyle = colour;
    ctx.fillStyle = colour;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    [[6, 4], [12, 3], [18, 4]].forEach(([x, y]) => {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(13, 16);
      ctx.stroke();
    });
    ctx.beginPath();
    ctx.arc(13, 18.5, 3.4, 0, Math.PI * 2);
    ctx.fill();
  },
  tabletennis(ctx, colour) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(9, 8, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = colour;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(12, 12);
    ctx.lineTo(20, 20);
    ctx.stroke();
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(15, 15);
    ctx.lineTo(21.5, 8.5);
    ctx.stroke();
  },
  football(ctx, colour) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(12, 12, 9.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.7;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(12, 8.2);
    ctx.lineTo(15.6, 10.8);
    ctx.lineTo(14.2, 15.2);
    ctx.lineTo(9.8, 15.2);
    ctx.lineTo(8.4, 10.8);
    ctx.closePath();
    ctx.stroke();
  },
  basketball(ctx, colour) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(12, 12, 9.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(12, 2.5);
    ctx.lineTo(12, 21.5);
    ctx.moveTo(2.5, 12);
    ctx.lineTo(21.5, 12);
    ctx.moveTo(5.5, 6);
    ctx.bezierCurveTo(9, 10, 9, 14, 5.5, 18);
    ctx.moveTo(18.5, 6);
    ctx.bezierCurveTo(15, 10, 15, 14, 18.5, 18);
    ctx.stroke();
  },
  hockey(ctx, colour) {
    ctx.strokeStyle = colour;
    ctx.fillStyle = colour;
    ctx.lineCap = 'round';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(9, 2.5);
    ctx.lineTo(13.5, 15);
    ctx.quadraticCurveTo(14.5, 19, 19, 19);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(17.5, 20, 2, 0, Math.PI * 2);
    ctx.fill();
  },
};

function drawIcon(ctx, sportId, x, y, size, colour) {
  const icon = ICONS[sportId];
  if (!icon || typeof Path2D === 'undefined') return;
  ctx.save();
  ctx.translate(x, y);
  if (sportId === 'volleyball') {
    const off = icon(ctx, colour, Math.round(size));
    if (off) ctx.drawImage(off, 0, 0, size, size);
  } else {
    ctx.scale(size / 24, size / 24);
    icon(ctx, colour);
  }
  ctx.restore();
}

// The Score Easy stroke ball mark: the exact geometry of scripts/app-icon/a-mark.svg
// (the same six seams the app's BrandMark renders), so the footer mark IS the app logo.
function drawBrand(ctx, x, y, size, colour) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 32, size / 32);
  ctx.strokeStyle = colour;
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.arc(16, 16, 13.5, 0, Math.PI * 2);
  ctx.stroke();
  if (typeof Path2D === 'undefined') { ctx.restore(); return; }
  ['M16 2.5c0 0-1.2 6.8 3.5 12.5s11.2 5.8 11.2 5.8', 'M4.2 8.5c0 0 6.2 2.2 12.8 0s9-7.2 9-7.2',
    'M4 22c0 0 5.5-4.5 4.8-12S3.5 3 3.5 3', 'M16 29.5c0 0 1-7-3.8-12.5S1.5 11.5 1.5 11.5',
    'M28 22.5c0 0-6 2-12.5-.5s-8.8-7.5-8.8-7.5', 'M28.5 9c0 0-5.8 4.2-5 12s5 8.5 5 8.5']
    .forEach((d) => ctx.stroke(new Path2D(d)));
  ctx.restore();
}

function teamCard(ctx, x, y, w, h, team, col, opts) {
  softShadow(ctx, x, y, w, h, 46, kit.ink, 0.22, 40, 18);
  ctx.save();
  rr(ctx, x, y, w, h, 46);
  ctx.fillStyle = col.core;
  ctx.fill();
  ctx.restore();
  ctx.save();
  rr(ctx, x, y, w, h, 46);
  ctx.clip();
  // One smooth 168deg team gradient, exactly like the on-screen team cards: no sheen band,
  // no overlay, so no seam can print across the card.
  ctx.fillStyle = cssLinear(ctx, x, y, w, h, 168, [[0, col.hi], [0.52, col.core], [1, col.lo]]);
  ctx.fillRect(x, y, w, h);
  ctx.restore();

  ctx.textBaseline = 'alphabetic';
  const padX = 50;
  // A multi-innings Test score ("210/all & 150/all") is far wider than a set count: shrink
  // the numerals until the block fits its half of the card, so the share never prints a
  // clipped score. The name then takes whatever room is left — but never less than a
  // legible floor (#315): an over-wide score keeps shrinking past the old 56px stop
  // (to 30px, then an ellipsis) instead of starving the name into a collision.
  const NAME_MIN_W = 240;
  const scoreMax = w - padX * 2 - 36 - NAME_MIN_W;
  let size = opts.scoreSize;
  ctx.font = font(800, size, FONT.num);
  let scoreW = ctx.measureText(String(team.score)).width;
  while (scoreW > scoreMax && size > 30) {
    size -= 8;
    ctx.font = font(800, size, FONT.num);
    scoreW = ctx.measureText(String(team.score)).width;
  }
  let scoreText = String(team.score);
  if (scoreW > scoreMax) {
    while (scoreText.length > 1 && ctx.measureText(scoreText + '...').width > scoreMax) scoreText = scoreText.slice(0, -1);
    scoreText += '...';
    scoreW = ctx.measureText(scoreText).width;
  }
  const nameMax = Math.max(w - padX * 2 - scoreW - 36, NAME_MIN_W);
  if (opts.winner) {
    ctx.fillStyle = kit.gold;
    rr(ctx, x + padX, y + 40, 188, 58, 29);
    ctx.fill();
    fitLine(ctx, 'WINNER', x + padX + 94, y + 80, 800, 30, FONT.sans, 160, 'center', kit.onGold);
  }
  const wrapped = wrapName(ctx, team.name, 800, opts.nameSize, FONT.disp, nameMax);
  ctx.fillStyle = col.on;
  ctx.font = font(800, wrapped.size, FONT.disp);
  ctx.textAlign = 'left';
  const lh = wrapped.size * 1.04;
  // The name sits on the numeral's baseline, so a card reads as one scoreboard row.
  const firstY = y + opts.scoreBase - (wrapped.lines.length - 1) * lh;
  wrapped.lines.forEach((line, i) => ctx.fillText(line, x + padX, firstY + i * lh));

  ctx.fillStyle = col.on;
  ctx.font = font(800, size, FONT.num);
  ctx.textAlign = 'right';
  ctx.fillText(scoreText, x + w - padX, y + opts.scoreBase);
  if (team.unit) {
    fitLine(ctx, team.unit, x + w - padX, y + opts.scoreBase + opts.unitGap, 700, 32, FONT.sans, 240, 'right', col.on);
  }
}

function chipRow(ctx, chip, x, y, w, h, colours) {
  softShadow(ctx, x, y, w, h, 30, kit.ink, 0.1, 26, 10);
  ctx.save();
  rr(ctx, x, y, w, h, 30);
  ctx.fillStyle = kit.surface;
  ctx.fill();
  ctx.restore();
  ctx.save();
  rr(ctx, x + 1, y + 1, w - 2, h - 2, 29);
  ctx.globalAlpha = 0.11;
  ctx.lineWidth = 2;
  ctx.strokeStyle = kit.ink;
  ctx.stroke();
  ctx.restore();
  const dotCol = chip.side ? colours[chip.side].core : null;
  let tx = x + 32;
  if (dotCol) {
    ctx.fillStyle = dotCol;
    ctx.beginPath();
    ctx.arc(tx + 11, y + h / 2, 11, 0, Math.PI * 2);
    ctx.fill();
    tx += 34;
  }
  ctx.textBaseline = 'middle';
  ctx.font = font(650, 30, FONT.sans);
  const labelW = ctx.measureText(chip.label).width;
  ctx.fillStyle = kit.inkSoft;
  ctx.textAlign = 'left';
  ctx.fillText(chip.label, tx, y + h / 2 + 1);
  const room = x + w - 32 - (tx + labelW + 24);
  fitLine(ctx, chip.score, x + w - 32, y + h / 2 + 2, 800, 58, FONT.num, room, 'right', kit.ink, 30);
  ctx.textBaseline = 'alphabetic';
}

function drawShareCard(ctx, card) {
  const col = card.colours;
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = kit.canvas;
  ctx.fillRect(0, 0, W, H);
  // The board's own wash: two soft sport-colour glows from the top.
  glow(ctx, W * 0.15, 0, W * 0.9, 430, col.sport.core, 0.16);
  glow(ctx, W, 0, W * 0.75, 330, col.sport.core, 0.1);

  // Header: sport badge + title + sport line.
  ctx.save();
  rr(ctx, PAD, PAD, 100, 100, 30);
  ctx.fillStyle = cssLinear(ctx, PAD, PAD, 100, 100, 168, [[0, col.sport.hi], [0.55, col.sport.core], [1, col.sport.lo]]);
  ctx.fill();
  ctx.restore();
  drawIcon(ctx, card.sportId, PAD + 20, PAD + 20, 60, col.sport.on);
  ctx.textBaseline = 'alphabetic';
  fitLine(ctx, card.title, PAD + 128, PAD + 46, 800, 58, FONT.disp, CW - 128, 'left', kit.ink);
  fitLine(ctx, card.meta, PAD + 128, PAD + 90, 650, 31, FONT.sans, CW - 128, 'left', kit.inkSoft);

  // An odd last chip spans both columns, like the Finish screen.
  const chips = card.chips.map((c, i) => ({ ...c, wide: c.wide || (i === card.chips.length - 1 && card.chips.slice(0, i).reduce((n, k) => n + (k.wide ? 2 : 1), 0) % 2 === 0) }));
  const rows = Math.ceil(chips.reduce((n, c) => n + (c.wide ? 2 : 1), 0) / 2);
  const tier = rows <= 2 ? 0 : rows === 3 ? 1 : 2;
  let y = 228;
  const winH = [336, 304, 268][tier];
  const runH = [212, 188, 176][tier];
  const numWin = (len) => (len > 3 ? [200, 190, 180][tier] : [250, 232, 212][tier]);
  const numRun = (len) => (len > 3 ? [128, 124, 112][tier] : [150, 140, 120][tier]);
  const sides = [['team1', card.team1], ['team2', card.team2]];
  const winSide = card.outcome === 'win' ? card.winnerSide : null;
  if (winSide) {
    const win = card[winSide];
    const lose = card[winSide === 'team1' ? 'team2' : 'team1'];
    teamCard(ctx, PAD, y, CW, winH, win, col[winSide], { winner: true, nameSize: 72, scoreSize: numWin(String(win.score).length), scoreBase: winH - 78, unitGap: 54 });
    y += winH + 20;
    teamCard(ctx, PAD, y, CW, runH, lose, col[winSide === 'team1' ? 'team2' : 'team1'], { nameSize: 54, scoreSize: numRun(String(lose.score).length), scoreBase: runH - 66, unitGap: 40 });
    y += runH;
  } else {
    sides.forEach(([side, team], i) => {
      teamCard(ctx, PAD, y, CW, runH + 36, team, col[side], { nameSize: 58, scoreSize: numRun(String(team.score).length) + 20, scoreBase: runH + 36 - 66, unitGap: 40 });
      y += runH + 36 + (i === 0 ? 24 : 0);
    });
  }

  // Result line: the sentence a viewer reads first, set in the display face.
  y += tier === 2 ? 40 : 46;
  fitLine(ctx, card.resultLine, PAD, y + 38, 800, 46, FONT.disp, CW, 'left', kit.ink, 30);
  y += 38 + (tier === 2 ? 38 : 36);

  // Chips: two columns, wide ones span both.
  const chipH = [112, 96, 84][tier];
  const gap = tier === 2 ? 12 : 14;
  const colW = (CW - gap) / 2;
  let cx = 0;
  let cy = y;
  chips.forEach((chip) => {
    if (chip.wide && cx === 1) { cx = 0; cy += chipH + gap; }
    const w = chip.wide ? CW : colW;
    chipRow(ctx, chip, PAD + (chip.wide ? 0 : cx * (colW + gap)), cy, w, chipH, col);
    if (chip.wide) { cx = 0; cy += chipH + gap; } else if (cx === 0) cx = 1; else { cx = 0; cy += chipH + gap; }
  });

  // Footer: hairline, match meta left, brand right.
  ctx.save();
  ctx.globalAlpha = 0.11;
  ctx.fillStyle = kit.ink;
  ctx.fillRect(PAD, 1224, CW, 2);
  ctx.restore();
  ctx.textBaseline = 'alphabetic';
  fitLine(ctx, card.footer, PAD, 1286, 600, 30, FONT.sans, CW - 330, 'left', kit.inkSoft, 22);
  drawBrand(ctx, W - PAD - 232, 1252, 46, kit.ink);
  fitLine(ctx, 'Score Easy', W - PAD, 1288, 800, 42, FONT.disp, 170, 'right', kit.ink);
  ctx.restore();
}

async function ensureCardFonts() {
  const faces = [
    '800 58px "Bricolage Grotesque"',
    '650 31px Figtree',
    '800 250px "Barlow Condensed"',
    '700 32px Figtree',
  ];
  try {
    const loader = globalThis.document?.fonts?.load;
    if (typeof loader !== 'function') return;
    await Promise.all(faces.map((spec) => loader.call(globalThis.document.fonts, spec, 'Ag')));
  } catch {
    // A card set in fallback faces still beats no card.
  }
}

// Use the same FinishModel the board shows. Drawing a card must never decide a sport rule.
export async function renderScoreCardImage({ model, sportId, sportName, meta, date, venue, team1Colour, team2Colour }) {
  await ensureCardFonts();
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable.');
  const { A, B } = deriveTeamColours(team1Colour, team2Colour);
  const sport = deriveIdentityColour(getSportById(sportId)?.identityColour);
  const colours = { sport, team1: A, team2: B };
  const winSide = model.outcome === 'win' ? model.winnerSide : null;
  const winner = winSide ? model[winSide] : null;
  const loser = winSide ? model[winSide === 'team1' ? 'team2' : 'team1'] : null;
  const title = model.outcome === 'none' ? 'No result' : 'Full time';
  const headline = [sportName, meta].filter(Boolean).join(' · ');
  const resultLine = model.outcome === 'win' && winner && loser
    ? `${model.headline} ${winner.score}–${loser.score}${model.detail ? ` · ${model.detail}` : ''}`
    : model.headline;
  const played = date ? new Date(date) : null;
  const playedTime = played ? played.getTime() : NaN;
  const dateLabel = Number.isFinite(playedTime) ? played.toLocaleDateString(undefined, { dateStyle: 'medium' }) : '';
  drawShareCard(ctx, {
    sportId,
    title,
    meta: headline,
    outcome: model.outcome,
    winnerSide: winSide,
    team1: { ...model.team1 },
    team2: { ...model.team2 },
    resultLine,
    chips: (model.chips || []).map((chip) => ({ ...chip })),
    footer: [dateLabel, venue].filter(Boolean).join(' · '),
    colours,
  });

  // Keep file sharing inside the tap's user activation, including on WebKit.
  const data = canvas.toDataURL('image/png');
  if (!data.startsWith('data:image/png;base64,')) throw new Error('PNG encoding failed.');
  const bytes = Uint8Array.from(atob(data.slice(data.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: 'image/png' });
}

export function scoreCardFilename(model) {
  const slug = (name, fallback) => Array.from(name.normalize('NFC').toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '')).slice(0, 28).join('') || fallback;
  return `${slug(model.team1.name, 'team-1')}-vs-${slug(model.team2.name, 'team-2')}-scoreeasy.png`;
}

export const SHARE_CARD_WIDTH = W;
export const SHARE_CARD_HEIGHT = H;
