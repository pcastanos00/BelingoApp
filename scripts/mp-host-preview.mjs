// Visual run of the multiplayer flow on the TV: node scripts/mp-host-preview.mjs
import { chromium, devices } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const base = process.argv[2] || 'http://127.0.0.1:5173';
const out = new URL('../test-results/screens/', import.meta.url).pathname;
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
const tv = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
tv.on('pageerror', (e) => errors.push(`TV ${e.message}`));
tv.on('console', (m) => { if (m.type() === 'error') errors.push(`TV ${m.text()}`); });
const shot = (n) => tv.screenshot({ path: `${out}tv-${n}.png` });

await tv.goto(`${base}/host`);
await tv.evaluate(() => { localStorage.clear(); localStorage.setItem('bingo-90:settings', JSON.stringify({ speech: false, announcer: 'tradicional' })); });
await tv.reload();
await tv.waitForTimeout(1500);
await tv.click('[data-act="new"]');
await tv.waitForSelector('.mode-dialog');
await tv.waitForTimeout(400);
await shot('1-modes');
await tv.click('[data-mode="digital"]');
await tv.waitForSelector('#lobby:not([hidden]) .qr svg');
await tv.click('[data-setting="marking"] input[value="auto"] + span');
await tv.waitForTimeout(800);
await shot('2-lobby-empty');
const joinUrl = await tv.getAttribute('#lobby', 'data-join-url');
const joinPath = new URL(joinUrl).pathname;

const phones = [];
for (const [name, avatar] of [['Pablo', 'zorro'], ['María', 'conejo'], ['Abuela Carmen', 'buho']]) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`${name} ${e.message}`));
  await p.goto(`${base}${joinPath}`);
  await p.fill('#name', name);
  await p.click(`[data-avatar="${avatar}"]`);
  await p.click('#join-btn');
  await p.waitForSelector('.v-wait');
  phones.push(p);
  await tv.waitForTimeout(350);
}
await tv.waitForTimeout(250);
await shot('3-lobby-welcome');
await tv.waitForTimeout(2600);
await shot('4-lobby-players');

await tv.click('[data-lobby="start"]');
await tv.waitForSelector('#game:not([hidden])');
await tv.waitForTimeout(2500);
const session = await tv.evaluate(() => JSON.parse(localStorage.getItem('bingo-90:host:session')));
const card = await phones[0].evaluate(() => window.__play.state.me.cards[0]);
const row = card.grid[1].filter((n) => n != null);
await fetch(`${base}/api/test/rig`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...session, next: row }) }).catch(() => {});
for (let i = 0; i < 5; i++) {
  await tv.keyboard.press('Space');
  await tv.waitForFunction((n) => window.__bingo.engine.drawn.length === n && !window.__bingo.debug().busy, i + 1, { timeout: 20000 }).catch(async (e) => {
    console.log(await tv.evaluate(() => ({ dbg: window.__bingo.debug(), active: document.activeElement?.tagName + '#' + document.activeElement?.id, err: window.__bingo.engine.lastError, toast: document.querySelector('#toast').textContent, phase: window.__bingo.engine.phase, drawn: window.__bingo.engine.drawn, hold: window.__bingo.engine.room?.hold, label: document.querySelector('#draw-label').textContent, dlg: document.querySelector('.dlg-backdrop')?.hidden, cel: document.querySelector('#celebration').hidden, claim: document.querySelector('#claim-overlay').hidden })));
    await shot('stuck');
    throw e;
  });
}
await tv.waitForTimeout(1200);
await shot('5-game');
await phones[0].screenshot({ path: `${out}phone-5-game.png` });
await phones[0].click('#claim-line');
await tv.waitForSelector('#claim-overlay:not([hidden])');
await tv.waitForTimeout(900);
await shot('6-claim');
await tv.waitForSelector('.celebration .line-title', { timeout: 12000 });
await tv.waitForTimeout(1800);
await shot('7-line');
await phones[0].waitForTimeout(300);
await phones[0].screenshot({ path: `${out}phone-6-win.png` });
await phones[1].screenshot({ path: `${out}phone-7-other.png` });
await tv.click('[data-celebrate="continue"]');
await tv.waitForTimeout(500);
await phones[1].click('#claim-bingo');
await tv.waitForTimeout(1200);
await shot('8-false-claim');
console.log(errors.length ? errors : 'sin errores');
await browser.close();
