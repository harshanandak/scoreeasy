import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const dist = join(root, 'dist');
const outDir = join(root, 'docs', 'evidence', 'kit-craft-watch-tv');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };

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

async function shot(c, w, h, mobile, file) {
  await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await sleep(450);
  const { data } = await c.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(outDir, file), Buffer.from(data, 'base64'));
  console.log(`captured ${file}`);
}

async function load(c, base, sport, state, tv, blockFonts, extra = '') {
  await c.send('Network.enable', {});
  await c.send('Network.clearBrowserCache', {});
  await c.send('Network.setBlockedURLs', { urls: blockFonts ? ['*.woff2'] : [] });
  await c.send('Page.navigate', { url: `${base}/showcase/watch-evidence?sport=${sport}&state=${state}${tv ? '&tv=1' : ''}${extra}` });
  await sleep(tv ? 1800 : 1600);
  const found = await evalJs(c, tv ? `!!document.querySelector('.tv-board')` : `!!document.querySelector('.watch-pinned')`);
  if (!found) throw new Error(`${sport}/${state}${tv ? '/tv' : ''}: evidence screen did not render`);
  if (tv) await evalJs(c, `document.querySelector('.global-nav')?.remove()`);
}

// The approved concept shots (design commit b6dc71f) are committed under
// docs/evidence/kit-craft-watch-tv/concepts, so a fresh checkout can compare without that object.
function extractConcepts() {
  const conceptDir = join(outDir, 'concepts');
  const files = ['watch-volleyball-390.png', 'watch-volleyball-390-dark.png', 'watch-volleyball-states-390.png', 'watch-cricket-390.png', 'watch-kabaddi-390.png', 'tv-volleyball-1280.png', 'tv-cricket-1280.png', 'tv-kabaddi-1280.png'];
  const missing = files.filter((file) => !existsSync(join(conceptDir, file)));
  if (missing.length) throw new Error(`missing concept shots in ${conceptDir}: ${missing.join(', ')}`);
}

async function compareVerticalSafe(conceptFile, evidenceFile, outFile) {
  const concept = join(outDir, 'concepts', conceptFile);
  const evidence = join(outDir, evidenceFile);
  const a = sharp(concept);
  const b = sharp(evidence);
  const ma = await a.metadata();
  const mb = await b.metadata();
  const height = Math.min(ma.height, mb.height);
  const left = await a.resize({ height }).toBuffer();
  const right = await b.resize({ height }).toBuffer();
  const la = await sharp(left).metadata();
  const lb = await sharp(right).metadata();
  await sharp({ create: { width: la.width + lb.width + 12, height, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } } })
    .composite([{ input: left, left: 0, top: 0 }, { input: right, left: la.width + 12, top: 0 }])
    .png().toFile(join(outDir, outFile));
  console.log(`composed ${outFile}`);
}

async function main() {
  if (!existsSync(dist)) throw new Error('dist/ missing');
  mkdirSync(outDir, { recursive: true });
  extractConcepts();
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const profile = mkdtempSync(join(tmpdir(), 'se-watch-evidence-'));
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--force-color-profile=srgb', 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  const waitPort = async () => {
    const f = join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 100; i++) {
      try { return readFileSync(f, 'utf8').split('\n')[0].trim(); } catch { await sleep(100); }
    }
    throw new Error('Chrome did not start');
  };
  try {
    const debugPort = await waitPort();
    const tabs = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
    const c = connect(tabs[0].webSocketDebuggerUrl);
    await c.open;
    await c.send('Page.enable', {});
    await c.send('Runtime.enable', {});
    if (process.env.CRICKET_TV_ONLY) {
      await load(c, base, 'cricket', 'live', true, false);
      await shot(c, 1280, 720, false, 'tv-cricket-1280.png');
      await shot(c, 1920, 1080, false, 'tv-cricket-1920.png');
      await compareVerticalSafe('tv-cricket-1280.png', 'tv-cricket-1280.png', 'compare-tv-cricket-1280.png');
      c.close();
      return;
    }
    if (process.env.EXTRA_ONLY) {
      await load(c, base, 'volleyball', 'live', false, false);
      await evalJs(c, `document.documentElement.classList.add('dark')`);
      await shot(c, 390, 844, true, 'watch-volleyball-live-390-dark.png');
      await evalJs(c, `document.documentElement.classList.remove('dark')`);
      await load(c, base, 'volleyball', 'live', false, false);
      await evalJs(c, `document.querySelector('.sb-more')?.click()`);
      await sleep(500);
      await shot(c, 390, 844, true, 'watch-volleyball-options-390.png');
      await load(c, base, 'volleyball', 'final', false, false);
      await shot(c, 390, 844, true, 'watch-volleyball-final-390.png');
      await load(c, base, 'volleyball', 'abandoned', false, false);
      await shot(c, 390, 844, true, 'watch-volleyball-abandoned-390.png');
      await shot(c, 360, 780, true, 'watch-volleyball-abandoned-360.png');
      await load(c, base, 'volleyball', 'live', true, false, '&connection=offline');
      await shot(c, 1280, 720, false, 'tv-volleyball-offline-1280.png');
    } else if (!process.env.ONLY_TV) {
      for (const sport of ['volleyball', 'cricket', 'kabaddi']) {
        for (const [w, h] of [[390, 844], [360, 780]]) {
          for (const blocked of [false, true]) {
            await load(c, base, sport, 'live', false, blocked);
            await shot(c, w, h, true, `watch-${sport}-live-${w}${blocked ? '-fontsblocked' : ''}.png`);
          }
        }
      }
      for (const state of ['paused', 'final']) {
        await load(c, base, 'volleyball', state, false, false);
        await shot(c, 390, 844, true, `watch-volleyball-${state}-390.png`);
      }
    }
    for (const sport of (process.env.EXTRA_ONLY ? [] : ['volleyball', 'cricket', 'kabaddi'])) {
      await load(c, base, sport, 'live', true, false);
      await shot(c, 1280, 720, false, `tv-${sport}-1280.png`);
    }
    c.close();
  } finally {
    chrome.kill();
    server.close();
  }
  for (const sport of ['volleyball', 'cricket', 'kabaddi']) {
    if (!process.env.ONLY_TV && !process.env.EXTRA_ONLY) await compareVerticalSafe(`watch-${sport}-390.png`, `watch-${sport}-live-390.png`, `compare-watch-${sport}-390.png`);
    if (!process.env.EXTRA_ONLY) await compareVerticalSafe(`tv-${sport}-1280.png`, `tv-${sport}-1280.png`, `compare-tv-${sport}-1280.png`);
  }
  if (process.env.EXTRA_ONLY) await compareVerticalSafe('watch-volleyball-390-dark.png', 'watch-volleyball-live-390-dark.png', 'compare-watch-volleyball-390-dark.png');
  console.log('watch/tv evidence capture complete');
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
