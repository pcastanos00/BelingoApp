// Visual check of the card generator: node scripts/cards-preview.mjs [tag]
import { chromium } from '@playwright/test';
const base = 'http://127.0.0.1:5173';
const tag = process.argv[2] || 'now';
const out = new URL('../test-results/screens/', import.meta.url).pathname;
const browser = await chromium.launch({ channel: 'chromium' });
const errors = [];
for (const [w, h] of [[1920, 1080], [390, 844]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${base}/host?offline`);
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('bingo-90:settings', JSON.stringify({ speech: false })); });
  await page.reload();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'Generador de cartones' }).click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}cards-${tag}-${w}.png` });
  await page.close();
}
console.log(errors.length ? errors : 'sin errores');
await browser.close();
