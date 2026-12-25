// Captures the main screens at the target resolutions for visual review.
// Usage: node scripts/screenshots.mjs [baseUrl]   (ONLY=1920,390 to limit sizes)
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const base = process.argv[2] || 'http://127.0.0.1:5173/';
const sizes = [[1920, 1080], [1366, 768], [1024, 768], [390, 844]];
const out = new URL('../test-results/screens/', import.meta.url).pathname;
await mkdir(out, { recursive: true });

const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
const only = process.env.ONLY;
for (const [w, h] of sizes) {
  if (only && !only.split(',').includes(String(w))) continue;
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(base);
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('bingo-90:settings', JSON.stringify({ speech: false })); });
  await page.reload();
  await page.waitForTimeout(2600);
  await page.screenshot({ path: `${out}${w}x${h}-1-home.png` });
  await page.click('[data-act="new"]');
  await page.waitForTimeout(2600);
  await page.screenshot({ path: `${out}${w}x${h}-2-game.png` });
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Space');
    await page.waitForFunction((n) => window.__bingo.engine.drawn.length === n && !window.__bingo.debug().busy, i + 1, { timeout: 20000 });
    await page.waitForTimeout(300);
  }
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}${w}x${h}-3-drawn.png` });
  if (process.env.MID) {
    await page.keyboard.press('Space');
    await page.waitForTimeout(Number(process.env.MID));
    await page.screenshot({ path: `${out}${w}x${h}-4-mid.png` });
    await page.waitForFunction(() => !window.__bingo.debug().busy, null, { timeout: 20000 });
  }
  console.log(`${w}x${h}`, errors.length ? errors : 'sin errores');
  await page.close();
}
await browser.close();
