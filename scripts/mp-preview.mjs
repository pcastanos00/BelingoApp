// Visual preview of the mobile player app: node scripts/mp-preview.mjs
import { chromium, devices } from '@playwright/test';
import { io } from 'socket.io-client';
import { mkdir } from 'node:fs/promises';

const base = process.argv[2] || 'http://127.0.0.1:5173';
const out = new URL('../test-results/screens/', import.meta.url).pathname;
await mkdir(out, { recursive: true });
const call = (s, ev, p = {}) => new Promise((r) => s.emit(ev, p, r));

const host = io(base, { transports: ['websocket'] });
await new Promise((r) => host.on('connect', r));
const room = await call(host, 'host:create', { cardMode: 'digital' });
await call(host, 'host:settings', { settings: { cardsPerPlayer: 4, marking: process.env.MARKING || 'manual' } });

const browser = await chromium.launch({ channel: 'chromium' });
const ctx = await browser.newContext({ ...devices['iPhone 13'], hasTouch: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const shot = (n) => page.screenshot({ path: `${out}phone-${n}.png` });

await page.goto(`${base}/join/${room.code}`);
await page.waitForSelector('#join-form');
await page.fill('#name', 'Pablo');
await page.click('[data-avatar="zorro"]');
await page.click('[data-count="2"]');
await page.waitForTimeout(500);
await shot('1-join');
await page.click('#join-btn');
await page.waitForSelector('.v-wait');
await page.waitForTimeout(1300);
await shot('2-wait');

await call(host, 'host:start');
await page.waitForSelector('.v-game');
const phrases = ['la niña bonita', 'los dos patitos', '¡pega un brinco!', 'el abuelo', 'las campanadas', 'Navidad'];
const card = await page.evaluate(() => window.__play.state.me.cards[0]);
const rowNums = card.grid[0].filter((n) => n != null);
for (let i = 0; i < 6; i++) {
  const d = await call(host, 'host:draw');
  await call(host, 'host:reveal', { number: d.number, phrase: phrases[i] });
}
await page.waitForTimeout(800);
const drawn = await page.evaluate(() => window.__play.state.game.drawn);
for (const n of [...card.numbers.filter((x) => drawn.includes(x)), ...rowNums.slice(0, 3)]) {
  const cell = page.locator(`.card[data-card="${card.id}"] .cell[data-n="${n}"]`);
  if (!(await cell.getAttribute('class')).includes('marked')) await cell.tap();
}
await page.waitForTimeout(900);
await shot('3-game');
await page.click('#claim-bingo');
await page.waitForTimeout(1200);
await shot('4-invalid');
console.log(errors.length ? errors : 'sin errores', room.code);
await browser.close();
host.close();
