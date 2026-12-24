// Render stills or all frames of the Kora promo film with Playwright + Chromium.
// Usage:
//   node store/promo/build/render.mjs stills 1.0 4.2 7.5
//   node store/promo/build/render.mjs frames
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const mode = process.argv[2] || 'stills';
const FPS = 30;
const FRAMES = 900;

const chromePath = process.env.CHROME_PATH || path.join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium-1254', 'chrome-win64', 'chrome.exe');

const browser = await chromium.launch({
  executablePath: fs.existsSync(chromePath) ? chromePath : undefined,
  args: ['--font-render-hinting=none', '--disable-lcd-text', '--force-color-profile=srgb', '--hide-scrollbars']
});
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
page.on('pageerror', (err) => console.error('PAGE ERROR:', err.message));
page.on('console', (msg) => { if (msg.type() === 'error') console.error('CONSOLE:', msg.text()); });

const url = pathToFileURL(path.join(root, 'promo.html')).href;
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => window.__ready === true, null, { timeout: 30000 });

if (mode === 'stills') {
  const times = process.argv.slice(3).map(Number).filter((n) => !Number.isNaN(n));
  const list = times.length ? times : [0.8, 2.4, 3.7, 4.3, 5.6, 7.5, 9.0, 11.0, 12.6, 15.8, 17.3, 19.3, 20.7, 23.7, 24.9, 27.2, 29.1];
  const outDir = path.join(__dirname, 'stills');
  fs.mkdirSync(outDir, { recursive: true });
  for (const t of list) {
    await page.evaluate((time) => window.seek(time), t);
    await page.waitForTimeout(30);
    const name = `t_${t.toFixed(2).padStart(5, '0')}.png`;
    await page.screenshot({ path: path.join(outDir, name), type: 'png' });
    console.log('still', name);
  }
} else if (mode === 'frames') {
  const outDir = path.join(__dirname, 'frames');
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  const start = performance.now();
  for (let i = 0; i < FRAMES; i++) {
    await page.evaluate((time) => window.seek(time), i / FPS);
    await page.screenshot({
      path: path.join(outDir, `f_${String(i).padStart(4, '0')}.jpg`),
      type: 'jpeg',
      quality: 96
    });
    if (i % 60 === 0) {
      const elapsed = ((performance.now() - start) / 1000).toFixed(1);
      console.log(`frame ${i}/${FRAMES}  ${elapsed}s`);
    }
  }
  console.log('frames done', ((performance.now() - start) / 1000).toFixed(1) + 's');
} else if (mode === 'one') {
  const t = Number(process.argv[3] || 0);
  const out = process.argv[4] || path.join(__dirname, 'single.png');
  await page.evaluate((time) => window.seek(time), t);
  await page.waitForTimeout(40);
  await page.screenshot({ path: out, type: 'png' });
  console.log('wrote', out);
}

await browser.close();
