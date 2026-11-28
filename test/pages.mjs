// Each instrument page in headless Chrome: a tap starts the sound, the clip button appears, a 2 s clip of
// playing it has sound, and the page throws nothing. Screenshots go to test/out/<slug>.png to look at.
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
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

// how to play each for 2 s: [x, y] in shares of the screen, one tap after another
const PLAY = {
  'jaw-harp': [[0.5, 0.5], [0.4, 0.6], [0.6, 0.45], [0.5, 0.55]],
  'jaw-harp-lab': [[0.5, 0.5], [0.4, 0.6], [0.6, 0.45], [0.5, 0.55]],
  'hum-blade': [[0.5, 0.5], [0.2, 0.3], [0.8, 0.3], [0.5, 0.2]],
  handpan: [[0.5, 0.55], [0.5, 0.8], [0.3, 0.7], [0.7, 0.7]],
  v34head: [[0.5, 0.5], [0.5, 0.6]],
  harmonium: [[0.45, 0.8], [0.6, 0.8], [0.75, 0.55], [0.3, 0.55]],
};

const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
});
await mkdir(join(root, 'test/out'), { recursive: true });
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };

try {
  for (const [slug, taps] of Object.entries(PLAY)) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
    const loaded = [];
    page.on('request', (r) => loaded.push(r.url()));
    await page.goto(`${base}/instruments/${slug}/`, { waitUntil: 'networkidle' });
    await page.mouse.click(195, 420);
    const started = await page.waitForFunction(() => window.clip, null, { timeout: 8000 }).then(() => true, () => false);
    check(started, `${slug}: a tap starts it and the clip button appears`);
    if (slug === 'jaw-harp-lab') check(loaded.some((u) => u.includes('/engine/rezina-lab/jawharp.js')) && !loaded.some((u) => u.includes('/engine/rezina/')), `${slug}: plays the lab engine only`);
    if (!started) { console.log('     ', errors.join('; ')); await page.close(); continue; }
    await page.evaluate(() => window.clip.start());
    for (const [x, y] of taps) {
      await page.mouse.move(390 * x, 844 * y);
      await page.mouse.down();
      await page.mouse.move(390 * x + 30, 844 * y + 40, { steps: 8 });
      await page.mouse.up();
      await page.waitForTimeout(400);
    }
    await page.screenshot({ path: join(root, `test/out/${slug}.png`) });
    await page.evaluate(() => window.clip.stop());
    await page.waitForSelector('.pi-sheet video');
    const peak = await page.evaluate(async () => {
      const buf = await window.clip.lastFile.arrayBuffer();
      try {
        const d = (await new OfflineAudioContext(1, 48000, 48000).decodeAudioData(buf)).getChannelData(0);
        let p = 0;
        for (let i = 0; i < d.length; i++) p = Math.max(p, Math.abs(d[i]));
        return p;
      } catch (e) { return `cannot decode: ${e.message}`; }
    });
    check(typeof peak === 'number' && peak > 0.005, `${slug}: the clip has sound (peak ${typeof peak === 'number' ? peak.toFixed(3) : peak})`);
    check(errors.length === 0, `${slug}: no page errors ${errors.join('; ')}`);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
process.exit(failed ? 1 : 0);
