// Phone evidence for the Kit Craft finish & share build (2026-12-06).
// Renders the REAL app (dist/) in headless Chrome (windowsHide, zero visible windows),
// seeds completed tournaments per sport, and captures:
//   - finish screens (volleyball, cricket, kabaddi, tennis-quick, test-quick) at 390x844,
//     light + dark + light-with-webfonts-blocked for the tournament trio
//   - the tournament Details sheet, the History details sheet, and the share sheet open at 390x844, light + dark
//   - the Watch final share states (goals + kabaddi, via the temporary evidence harness)
//   - the generated 1080x1350 PNG share card (via the sheet's Save PNG download)
// Usage: VITE_SHOW_INTERNAL_ROUTES=true bun run build && node scripts/capture-finish-share.mjs
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const dist = join(root, 'dist');
const outDir = join(root, 'docs', 'evidence', 'kit-craft-finish-share');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };

function serve() {
  const server = createServer(async (req, res) => {
    try {
      const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      let file = join(dist, urlPath === '/' ? 'index.html' : urlPath.slice(1));
      if (!existsSync(file)) file = join(dist, 'index.html');
      const body = await readFile(file);
      res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function connect(url) {
  const ws = new WebSocket(url);
  let id = 0;
  const pending = new Map();
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  };
  const open = new Promise((res) => { ws.onopen = res; });
  const send = (method, params = {}) => new Promise((res, rej) => {
    const n = ++id;
    pending.set(n, (msg) => (msg.error ? rej(new Error(`${method}: ${msg.error.message}`)) : res(msg.result)));
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  return { open, send, close: () => ws.close() };
}

const evalJs = async (c, expression) => (await c.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;

const tournaments = {
  volleyball: {
    id: 1, name: 'Chennai Arena Cup', teams: [
      { id: 'c1', name: 'Chennai Challengers', color: '#d62828' },
      { id: 'c2', name: 'Kochi Spikers', color: '#1d4ed8' },
    ],
    format: { type: 'best-of', sets: 5 },
    phase: 'group', matches: [{
      id: 'm1', team1Id: 'c1', team2Id: 'c2', status: 'completed', winner: 'c1',
      setsWon1: 3, setsWon2: 1,
      sets: [
        { score1: 25, score2: 21, completed: true }, { score1: 22, score2: 25, completed: true },
        { score1: 25, score2: 19, completed: true }, { score1: 25, score2: 23, completed: true },
      ],
      completedAt: '2026-12-05T18:00:00.000Z',
    }], knockoutMatches: [],
  },
  cricket: {
    id: 1, name: 'Chennai T20 Cup', teams: [
      { id: 'c1', name: 'Chennai CC', color: '#00662a' },
      { id: 'c2', name: 'Mumbai CC', color: '#6838c6' },
    ],
    format: { preset: 'T20', overs: 20, players: 11 },
    phase: 'group', matches: [{
      id: 'm1', team1Id: 'c1', team2Id: 'c2', status: 'completed', winner: 'c2',
      battingOrder: ['c1', 'c2'],
      team1Score: { runs: 168, wickets: 7, balls: 120 },
      team2Score: { runs: 170, wickets: 3, balls: 111 },
      format: { preset: 'T20', overs: 20, players: 11 },
      completedAt: '2026-12-05T18:00:00.000Z',
    }], knockoutMatches: [],
  },
  kabaddi: {
    id: 1, name: 'Chennai Kabaddi Cup', teams: [
      { id: 'c1', name: 'Chennai Raiders', color: '#e11d74' },
      { id: 'c2', name: 'Mumbai Warriors', color: '#16a34a' },
    ],
    format: { mode: 'free' },
    phase: 'group', matches: [{
      id: 'm1', team1Id: 'c1', team2Id: 'c2', status: 'completed', winner: 'c1',
      score1: 34, score2: 31, completedAt: '2026-12-05T18:00:00.000Z',
    }], knockoutMatches: [],
  },
};

const storageKey = { volleyball: 'se_volleyball', cricket: 'se_cricket', kabaddi: 'se_kabaddi' };

async function seedAndLoad(c, base, sport, { dark = false, blockFonts = false, longNames = false } = {}) {
  const key = `se_local:guest:${storageKey[sport]}`;
  const tournament = structuredClone(tournaments[sport]);
  if (longNames) {
    tournament.teams[0].name = 'Chennai Challengers';
    tournament.teams[1].name = 'Ramarajanramanuj';
  }
  await c.send('Page.navigate', { url: `${base}/` });
  await sleep(1200);
  await evalJs(c, `localStorage.clear(); localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(JSON.stringify([tournament]))})`);
  if (blockFonts) {
    await c.send('Network.enable', {});
    await c.send('Network.setBlockedURLs', { urls: ['*.woff2'] });
  } else {
    try { await c.send('Network.setBlockedURLs', { urls: [] }); } catch { /* first run */ }
  }
  await c.send('Page.navigate', { url: `${base}/${sport}/tournament/1/match/m1/result` });
  await sleep(2500);
  if (dark) await evalJs(c, `document.documentElement.classList.add('dark')`);
  await sleep(800);
  const region = await evalJs(c, `!!document.querySelector('[data-screen="finish"]')`);
  if (!region) throw new Error(`${sport}: finish screen did not render`);
}

async function shot(c, w, h, dpr, file) {
  await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: true });
  await sleep(700);
  const { data } = await c.send('Page.captureScreenshot', { format: 'png' });
  const { writeFile } = await import('node:fs/promises');
  await writeFile(join(outDir, file), Buffer.from(data, 'base64'));
  console.log(`captured ${file}`);
}

async function main() {
  if (!existsSync(dist)) throw new Error('dist/ missing: run bun run build first');
  mkdirSync(outDir, { recursive: true });
  const server = await serve();
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  const profile = mkdtempSync(join(tmpdir(), 'se-evidence-'));
  const downloads = mkdtempSync(join(tmpdir(), 'se-evidence-dl-'));
  const chrome = spawn(CHROME, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--force-color-profile=srgb', 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  const waitPort = async () => {
    const f = join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 100; i++) {
      try {
        const { readFileSync } = await import('node:fs');
        return readFileSync(f, 'utf8').split('\n')[0].trim();
      } catch { await sleep(100); }
    }
    throw new Error('Chrome did not start');
  };
  try {
    const portDebug = await waitPort();
    const res = await fetch(`http://127.0.0.1:${portDebug}/json/list`);
    const tabs = await res.json();
    const c = connect(tabs[0].webSocketDebuggerUrl);
    await c.open;
    await c.send('Page.enable', {});
    await c.send('Runtime.enable', {});
    await c.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });

    for (const sport of ['volleyball', 'cricket', 'kabaddi'].filter((s) => !process.env.ONLY || process.env.ONLY === s)) {
      await seedAndLoad(c, base, sport, {});
      await shot(c, 390, 844, 2, `finish-${sport}-390.png`);
      await seedAndLoad(c, base, sport, { dark: true });
      await shot(c, 390, 844, 2, `finish-${sport}-390-dark.png`);
      await seedAndLoad(c, base, sport, {});
      await shot(c, 360, 780, 2, `finish-${sport}-360.png`);
      await seedAndLoad(c, base, sport, { dark: true });
      await shot(c, 360, 780, 2, `finish-${sport}-360-dark.png`);
      await seedAndLoad(c, base, sport, { blockFonts: true });
      await shot(c, 390, 844, 2, `finish-${sport}-390-fontsblocked.png`);
    }

    // Long-name check: a multi-word name breaks only at spaces, a 16-character
    // single word shrinks instead of splitting mid-word.
    for (const w of [390, 360]) {
      await seedAndLoad(c, base, 'volleyball', { longNames: true });
      await shot(c, w, w === 390 ? 844 : 780, 2, `finish-volleyball-long-${w}.png`);
    }

    // Share sheet open (volleyball result), light + dark. The sheet is a MonoSheet now,
    // so its controls live under [role="dialog"], not .sb-sheet.
    await seedAndLoad(c, base, 'volleyball', {});
    await c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await evalJs(c, `[...document.querySelectorAll('button')].find(b => b.textContent.includes('Share score card')).click()`);
    await sleep(2500);
    await shot(c, 390, 844, 2, 'share-sheet-390.png');
    await evalJs(c, `[...document.querySelectorAll('[role="dialog"] button')].find(b => b.textContent === 'Done').click()`);
    await sleep(500);
    await evalJs(c, `document.documentElement.classList.add('dark')`);
    await sleep(500);
    await evalJs(c, `[...document.querySelectorAll('button')].find(b => b.textContent.includes('Share score card')).click()`);
    await sleep(2500);
    await shot(c, 390, 844, 2, 'share-sheet-390-dark.png');

    // The real 1080x1350 PNG via the sheet's Save PNG download.
    const { readdir } = await import('node:fs/promises');
    await evalJs(c, `[...document.querySelectorAll('[role="dialog"] button')].find(b => b.textContent.includes('Save PNG')).click()`);
    let png = null;
    for (let i = 0; i < 50; i++) {
      const files = (await readdir(downloads)).filter((f) => f.endsWith('.png'));
      if (files.length > 0) { png = files[0]; break; }
      await sleep(200);
    }
    if (!png) throw new Error('share card download did not land');
    const { copyFile } = await import('node:fs/promises');
    await copyFile(join(downloads, png), join(outDir, 'share-card-1080x1350.png'));
    console.log('captured share-card-1080x1350.png');

    // Details sheet on the tournament result (Full scorecard / Match details).
    await seedAndLoad(c, base, 'volleyball', {});
    await c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await evalJs(c, `[...document.querySelectorAll('button')].find(b => b.textContent === 'Details').click()`);
    await sleep(1500);
    await shot(c, 390, 844, 2, 'details-volleyball-390.png');
    await evalJs(c, `document.querySelector('.mono-sheet-backdrop-button').click()`);
    await sleep(800);

    // History details for the same tournament match (View result + Share score card).
    await c.send('Page.navigate', { url: `${base}/` });
    await sleep(1200);
    await evalJs(c, `localStorage.clear(); localStorage.setItem('se_local:guest:se_volleyball', ${JSON.stringify(JSON.stringify([tournaments.volleyball]))})`);
    await c.send('Page.navigate', { url: `${base}/history` });
    await sleep(2500);
    await evalJs(c, `[...document.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') || '').includes('View details')).click()`);
    await sleep(1500);
    await shot(c, 390, 844, 2, 'history-details-390.png');

    // Quick-finish screens, seeded as completed quick matches and reopened by address.
    const quickSeeds = {
      tennis: [{
        id: 300, sport: 'tennis', status: 'completed', team1: 'Ana', team2: 'Bea',
        team1Name: 'Ana', team2Name: 'Bea', format: { sets: 3 }, winner: 'Ana',
        completedAt: '2026-12-05T18:00:00.000Z', score1: 2, score2: 0,
        sets: [{ score1: 6, score2: 4, completed: true }, { score1: 6, score2: 2, completed: true }],
      }],
      test: [{
        id: 300, sport: 'cricket', status: 'completed', team1: 'Alpha', team2: 'Beta',
        team1Name: 'Alpha', team2Name: 'Beta', team1Id: 'A', team2Id: 'B',
        format: { preset: 'test', players: 11, totalInnings: 4, overs: null },
        winner: 'Alpha', winDesc: 'Won by 50 runs', completedAt: '2026-12-05T18:00:00.000Z',
        currentInningsIndex: 3,
        innings: [
          { teamId: 'A', runs: 210, wickets: 10, balls: 300, allOut: true },
          { teamId: 'B', runs: 190, wickets: 10, balls: 290, allOut: true },
          { teamId: 'A', runs: 150, wickets: 10, balls: 200, allOut: true },
          { teamId: 'B', runs: 120, wickets: 10, balls: 180, allOut: true },
        ],
      }],
    };
    for (const [name, matches] of Object.entries(quickSeeds)) {
      await c.send('Page.navigate', { url: `${base}/` });
      await sleep(1200);
      await evalJs(c, `localStorage.clear(); localStorage.setItem('se_local:guest:se_quickmatches', ${JSON.stringify(JSON.stringify(matches))})`);
      const route = name === 'tennis' ? '/tennis/quick?result=300' : '/cricket/quick?result=300';
      await c.send('Page.navigate', { url: `${base}${route}` });
      await sleep(2500);
      await c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      const region = await evalJs(c, `!!document.querySelector('[data-screen="finish"]')`);
      if (!region) throw new Error(`${route}: finish screen did not render`);
      await shot(c, 390, 844, 2, name === 'tennis' ? 'finish-tennis-quick-390.png' : 'finish-test-quick-390.png');
    }

    // Watch final share states via the temporary evidence harness (internal routes).
    // Goals: open the share sheet, so the shot proves the watch trigger wires the same card.
    await c.send('Page.navigate', { url: `${base}/showcase/evidence-watch-goals` });
    await sleep(2500);
    await c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await evalJs(c, `[...document.querySelectorAll('button')].find(b => b.textContent.includes('Share score card')).click()`);
    await sleep(2500);
    await shot(c, 390, 844, 2, 'watch-goals-390.png');
    // Kabaddi: the full finished watch result, which carries the share trigger.
    await c.send('Page.navigate', { url: `${base}/showcase/evidence-watch-kabaddi` });
    await sleep(2500);
    await c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await shot(c, 390, 844, 2, 'watch-kabaddi-390.png');
    c.close();
  } finally {
    chrome.kill();
    server.close();
  }
}

main().then(() => console.log('evidence capture complete')).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
