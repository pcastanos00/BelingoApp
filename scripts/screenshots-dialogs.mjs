// Captures dialogs, celebrations and secondary screens for visual review.
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const base = process.argv[2] || 'http://127.0.0.1:5173/';
const out = new URL('../test-results/screens/', import.meta.url).pathname;
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
const [w, h] = (process.env.SIZE || '1920x1080').split('x').map(Number);
const page = await browser.newPage({ viewport: { width: w, height: h } });
const shot = (name) => page.screenshot({ path: `${out}${w}x${h}-${name}.png` });

await page.goto(base);
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('bingo-90:settings', JSON.stringify({ speech: false })); });
await page.reload();
await page.waitForTimeout(1500);

await page.getByRole('button', { name: 'Generador de cartones' }).click();
await page.getByText('Series de 6').click();
await page.waitForTimeout(300);
await shot('5-cards');
const card = await page.evaluate(() => JSON.parse(localStorage.getItem('bingo-90:cards:last'))[0]);
await page.getByRole('button', { name: 'Volver' }).click();

await page.locator('.home-links [data-act="settings"]').click();
await page.waitForTimeout(600);
await shot('6-settings');
await page.keyboard.press('Escape');

await page.getByRole('button', { name: 'Nueva partida' }).click();
await page.waitForTimeout(1800);
await page.evaluate((nums) => {
  const e = window.__bingo.engine;
  e.state.order = [...nums, ...e.state.order.filter((n) => !nums.includes(n))];
  window.__bingo.settings.animations = false;
}, card.numbers);
for (let i = 0; i < 9; i++) {
  await page.keyboard.press('Space');
  await page.waitForFunction((n) => window.__bingo.engine.drawn.length === n && !window.__bingo.debug().busy, i + 1);
}
await page.keyboard.press('l');
await page.getByLabel('Número de cartón').fill(card.id);
await page.keyboard.press('Enter');
await page.waitForTimeout(400);
await shot('7-check-line');
await page.getByRole('button', { name: /Conceder línea/ }).click().catch(async () => {
  await page.getByRole('button', { name: /Validar manualmente/ }).click();
});
await page.waitForTimeout(1600);
await shot('8-line');
await page.locator('[data-celebrate="continue"]').click();
await page.keyboard.press('b');
await page.getByRole('tab', { name: /Introducir/ }).click();
const nums = await page.evaluate(() => window.__bingo.engine.drawn.slice(0, 15));
const inputs = page.locator('[data-num]');
for (let i = 0; i < 12; i++) await inputs.nth(i).fill(String(nums[i] ?? 88));
await inputs.nth(12).fill('88');
await page.getByRole('button', { name: 'Comprobar' }).click();
await page.waitForTimeout(300);
await shot('9-check-bingo');
await page.getByRole('button', { name: /Validar manualmente/ }).click();
await page.waitForTimeout(2600);
await shot('10-bingo');
await page.locator('[data-celebrate="close"]').click();
await page.keyboard.press('h');
await page.waitForTimeout(400);
await shot('11-history');
await browser.close();
console.log('ok');
