// Render build/og.html to assets/og.png (1200 × 630) with headless Chromium.
// Needs the local preview server running (node store/website/build/serve.mjs 4174)
// and Playwright with Chromium installed (npm install --no-save playwright).
// Usage: node store/website/build/og-render.mjs [port] [chromium executable path]
// (or set CHROME_PATH instead of the second argument).
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const site = path.resolve(__dirname, '..');
const root = path.resolve(site, '..', '..');
const port = process.argv[2] || '4174';
const executablePath = process.argv[3] || process.env.CHROME_PATH || undefined;
const require = createRequire(path.join(root, 'package.json'));
const { chromium } = require('playwright');

const browser = await chromium.launch(executablePath ? { executablePath } : {});
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${port}/build/og.html`, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => {
    const img = document.querySelector('.phone img');
    return img && img.complete && img.naturalWidth > 0;
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(site, 'assets', 'og.png'), type: 'png' });
  console.log('Saved store/website/assets/og.png (1200 × 630)');
} finally {
  await browser.close();
}
