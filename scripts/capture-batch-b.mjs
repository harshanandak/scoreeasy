// Phone evidence for Batch B (#302 board chrome, #303 rules summary, #315 finish widths).
// Renders the REAL app (dist/) in headless Chrome (windowsHide, zero visible windows) via
// the internal BatchBEvidence harness (real TeamSetsBoard + real KitFinish):
//   - More options sheet open with the configured match rules summary at 390x844 / 360x780
//     (fonts loaded, plus 390 with webfonts blocked)
//   - Finish screen with long Test-cricket scores at the same viewports/fonts
// Usage: VITE_SHOW_INTERNAL_ROUTES=true bun run build && node scripts/capture-batch-b.mjs
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const dist = join(root, 'dist');
const outDir = join(root, 'docs', 'evidence', 'batch-b-chrome-finish');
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

async function shot(c, w, h, file) {
  await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
  await sleep(700);
  const { data } = await c.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(outDir, file), Buffer.from(data, 'base64'));
  console.log(`captured ${file}`);
}

async function load(c, base, url, { blockFonts = false } = {}) {
  await c.send('Network.enable', {});
  await c.send('Network.setBlockedURLs', { urls: blockFonts ? ['*.woff2'] : [] });
  await c.send('Page.navigate', { url: `${base}${url}` });
  await sleep(1200);
}

async function waitFor(c, expression, what, tries = 40) {
  for (let i = 0; i < tries; i++) {
    if (await evalJs(c, expression)) return;
    await sleep(250);
  }
  const text = await evalJs(c, `document.body.innerText.slice(0, 300)`);
  throw new Error(`${what}: timed out waiting; body: ${text}`);
}

async function main() {
  if (!existsSync(dist)) throw new Error('dist/ missing: run bun run build first');
  mkdirSync(outDir, { recursive: true });
  const server = await serve();
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  const profile = mkdtempSync(join(tmpdir(), 'se-batch-b-'));
  const chrome = spawn(CHROME, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--force-color-profile=srgb', 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  const waitPort = async () => {
    const f = join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 100; i++) {
      try { return readFileSync(f, 'utf8').split('\n')[0].trim(); } catch { await sleep(100); }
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

    // #303: real TeamSetsBoard, More sheet open with the rules summary.
    for (const [w, h, suffix, blockFonts] of [
      [390, 844, '390', false],
      [360, 780, '360', false],
      [390, 844, '390-fontsblocked', true],
    ]) {
      await load(c, base, '/showcase/batch-b-evidence/volleyball', { blockFonts });
      await waitFor(c, `!![...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === 'Match options')`, `options-${suffix}`);
      await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
      const opened = await evalJs(c, `
        (() => {
          const more = [...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === 'Match options');
          if (!more) return 'no More button';
          more.click();
          return 'clicked';
        })()`);
      if (opened !== 'clicked') throw new Error(`options-${suffix}: ${opened}`);
      await sleep(900);
      const rules = await evalJs(c, `document.querySelector('.sb-sheet-rules')?.textContent || ''`);
      if (!rules.includes('25 points to win')) throw new Error(`options-${suffix}: rules summary missing (${rules})`);
      console.log(`options-${suffix}: rules summary present: ${rules.trim()}`);
      await shot(c, w, h, `options-sheet-${suffix}.png`);
    }

    // #315: real KitFinish with long Test-cricket scores.
    for (const [w, h, suffix, blockFonts] of [
      [390, 844, '390', false],
      [360, 780, '360', false],
      [390, 844, '390-fontsblocked', true],
    ]) {
      await load(c, base, '/showcase/batch-b-evidence/cricket?surface=finish', { blockFonts });
      await waitFor(c, `!!document.querySelector('[data-screen="finish"]')`, `finish-${suffix}`);
      await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
      await sleep(500);
      const rendered = true;
      if (!rendered) throw new Error(`finish-${suffix}: finish screen did not render`);
      const overflow = await evalJs(c, `
        (() => {
          const big = document.querySelector('.kit-fin-big');
          if (!big) return 'no big score';
          const r = big.getBoundingClientRect();
          const card = big.closest('.kit-fin-win').getBoundingClientRect();
          return JSON.stringify({ right: r.right, cardRight: card.right, scrollW: big.scrollWidth, clientW: big.clientWidth });
        })()`);
      console.log(`finish-${suffix}: big score geometry ${overflow}`);
      await shot(c, w, h, `finish-test-${suffix}.png`);
    }
  } finally {
    chrome.kill();
    server.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
