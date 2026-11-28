// The showcase's pictures: each instrument mid-play, without the clip buttons or the back link, as
// img/<slug>.png (phone-sized, 2×), then `python3 tools/shots.py` makes the webp cards and the share image.
//   node tools/shots.mjs      (headless Chrome, as the tests)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path.endsWith('/')) path += 'index.html';
  let body;
  try { body = await readFile(join(root, path)); } catch { return res.writeHead(404).end(); }
  res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body);
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}`;

// how to catch each one playing: a gesture, then the moment to take the picture
const PLAY = {
  'jaw-harp': async (p) => { await p.mouse.move(180, 430); await p.mouse.down(); await p.mouse.move(260, 380, { steps: 10 }); await p.waitForTimeout(120); },
  'hum-blade': async (p) => { await p.mouse.move(195, 600); await p.mouse.down(); await p.mouse.move(290, 260, { steps: 6 }); await p.waitForTimeout(60); },
  handpan: async (p) => {
    for (const [x, y] of [[195, 470], [130, 560], [270, 380]]) { await p.mouse.click(x, y, { button: 'right' }); await p.waitForTimeout(90); }
  },
  harmonium: async (p) => { await p.mouse.move(165, 700); await p.mouse.down(); await p.waitForTimeout(150); },
  v34head: async (p) => { await p.mouse.move(195, 500); await p.mouse.down(); await p.waitForTimeout(1600); await p.mouse.move(230, 430, { steps: 8 }); await p.waitForTimeout(400); },
};

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
for (const [slug, play] of Object.entries(PLAY)) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await page.goto(`${base}/instruments/${slug}/`, { waitUntil: 'networkidle' });
  await page.mouse.click(195, 420);
  await page.waitForFunction(() => window.clip, null, { timeout: 8000 });
  await page.addStyleTag({ content: '.pi-clip, #home, #fs { display: none !important }' });
  await page.waitForTimeout(800);
  await play(page);
  await page.screenshot({ path: join(root, `img/${slug}.png`) });
  await page.mouse.up().catch(() => {});
  await page.close();
  console.log('img/' + slug + '.png');
}
await browser.close();
server.close();
