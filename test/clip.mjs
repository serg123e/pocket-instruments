// Records a 2 s clip of frame/demo.html in headless Chrome with a fake camera and checks the file:
// a video of 720×1280 with sound. Saves one composed frame to test/out/frame-*.png to look at.
//   node test/clip.mjs          (needs playwright-core: npm i; Chrome at /usr/bin/google-chrome or $CHROME)
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer(async (req, res) => {
  try {
    const body = await readFile(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    res.writeHead(200, { 'content-type': TYPES[extname(req.url)] ?? 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };

try {
  await page.goto(`${base}/frame/demo.html`);
  await page.click('#go');
  await page.waitForFunction(() => window.clip);
  check(await page.isVisible('.pi-clip .rec'), 'the ● button is shown');
  await mkdir(join(root, 'test/out'), { recursive: true });
  const png = async (name) => {
    const url = await page.evaluate(() => window.clip.frame().toDataURL('image/png'));
    await writeFile(join(root, `test/out/${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
  };
  await page.mouse.move(200, 300);
  await png('frame-bars');                                   // no camera: sensor bars along the edges

  await page.click('.pi-clip .cam');
  await page.waitForFunction(() => document.querySelector('.pi-clip video').videoWidth > 0);
  check(await page.getAttribute('.pi-clip .cam', 'aria-pressed') === 'true', 'the camera turns on');
  await page.waitForTimeout(300);
  await png('frame-face');                                   // with the face circle

  await page.click('.pi-clip .rec');
  await page.mouse.move(100, 600, { steps: 20 });
  await page.waitForTimeout(2000);
  await page.click('.pi-clip .rec');
  await page.waitForSelector('.pi-sheet video');
  const file = await page.evaluate(async () => {
    const f = window.clip.lastFile;
    const v = document.querySelector('.pi-sheet video');
    await new Promise((r) => (v.readyState >= 1 ? r() : (v.onloadedmetadata = r)));
    return { size: f.size, type: f.type, name: f.name, w: v.videoWidth, h: v.videoHeight };
  });
  console.log('     ', file);
  check(file.size > 20000, 'the clip has data');
  check(/^video\//.test(file.type), 'it is a video');
  check(file.w === 720 && file.h === 1280, 'it is 720×1280');
  const len = await page.evaluate(async () => {
    // the length in the MP4 header (mvhd), not 0 as Chrome writes it
    const v = new DataView(await window.clip.lastFile.arrayBuffer());
    const u8 = new Uint8Array(v.buffer);
    for (let i = 0; i < u8.length - 4; i++) {
      if (u8[i] === 0x6d && u8[i + 1] === 0x76 && u8[i + 2] === 0x68 && u8[i + 3] === 0x64) {   // 'mvhd'
        const wide = u8[i + 4] === 1;
        const scale = v.getUint32(i + (wide ? 24 : 16)), dur = wide ? Number(v.getBigUint64(i + 28)) : v.getUint32(i + 20);
        return dur / scale;
      }
    }
    return 'not mp4';
  });
  check(len === 'not mp4' || (len > 1.8 && len < 3), `the header says how long it is (${len} s)`);
  const sound = await page.evaluate(async () => {
    // decode the clip's sound: it must not be silence
    const buf = await window.clip.lastFile.arrayBuffer();
    try {
      const a = await new OfflineAudioContext(1, 48000, 48000).decodeAudioData(buf);
      const d = a.getChannelData(0);
      let peak = 0;
      for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
      return peak;
    } catch (e) { return `cannot decode: ${e.message}`; }
  });
  check(typeof sound === 'number' && sound > 0.01, `it has sound (peak ${sound})`);
  check(!(await page.isVisible('.pi-clip .rec.on')), 'the ● button is back to idle');
  check(errors.length === 0, `no page errors ${errors.join('; ')}`);
} finally {
  await browser.close();
  server.close();
}
process.exit(failed ? 1 : 0);
