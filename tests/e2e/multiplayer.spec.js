import { test, expect, devices } from '@playwright/test';

// Full multiplayer game: one TV host and ten phones in separate browser contexts.
test.describe.configure({ mode: 'serial' });
test.setTimeout(240_000);

const PLAYERS = ['Pablo', 'María', 'Abuela Carmen', 'Lucía', 'Javi', 'Tío Paco', 'Sara', 'Hugo', 'Elena', 'Nico'];
const AVATARS = ['zorro', 'conejo', 'buho', 'gato', 'perro', 'oso', 'panda', 'rana', 'leon', 'pinguino'];

let browser;
let tv;
let phones = [];
let session;
const errors = [];

const engineOf = (page) => page.evaluate(() => {
  const e = window.__bingo.engine;
  return { drawn: [...e.drawn], status: e.status, hold: e.room?.hold || null, busy: window.__bingo.debug().busy };
});
const stateOf = (p) => p.evaluate(() => window.__play.state);

async function rig(next) {
  const res = await fetch('http://127.0.0.1:5174/api/test/rig', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...session, next }),
  });
  expect(res.ok).toBe(true);
}

async function drawOnTv(count = 1) {
  for (let i = 0; i < count; i++) {
    const before = (await engineOf(tv)).drawn.length;
    await tv.keyboard.press('Space');
    await tv.waitForFunction((n) => window.__bingo.engine.drawn.length === n + 1 && !window.__bingo.debug().busy, before, { timeout: 20_000 });
  }
}

async function phonesSee(count) {
  await Promise.all(phones.map((p) => p.waitForFunction((n) => window.__play.state?.game.drawn.length === n, count, { timeout: 15_000 })));
}

async function mark(page, cardId, numbers) {
  for (const n of numbers) {
    const cell = page.locator(`.card[data-card="${cardId}"] .cell[data-n="${n}"]`);
    if (!(await cell.getAttribute('class')).includes('marked')) await cell.tap();
  }
  await page.waitForFunction(([id, nums]) => nums.every((n) => window.__play.state.me.marks[id].includes(n)), [cardId, numbers]);
}

test.beforeAll(async ({ playwright }) => {
  browser = await playwright.chromium.launch({ channel: 'chromium' });
  const tvCtx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  tv = await tvCtx.newPage();
  tv.on('pageerror', (e) => errors.push(`TV: ${e.message}`));
  tv.on('console', (m) => { if (m.type() === 'error') errors.push(`TV: ${m.text()}`); });
});

test.afterAll(async () => { await browser?.close(); });

test('el anfitrión crea una sala digital y muestra un QR con la IP local', async () => {
  await tv.goto('/host');
  await tv.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('bingo-90:settings', JSON.stringify({ speech: false, animations: false, announcer: 'familiar' }));
  });
  await tv.reload();
  await tv.getByRole('button', { name: 'Nueva partida' }).click();
  await tv.locator('[data-mode="digital"]').click();
  await expect(tv.locator('#lobby')).toBeVisible();
  await expect(tv.locator('#lobby-qr svg')).toBeVisible();
  const url = await tv.getAttribute('#lobby', 'data-join-url');
  expect(url).toMatch(/^http:\/\/\d+\.\d+\.\d+\.\d+:5174\/join\/[A-Z0-9]{6}$/);
  expect(url).not.toMatch(/localhost|127\.0\.0\.1/);
  await expect(tv.locator('#lobby-code')).toHaveText(/^[A-Z0-9]{6}$/);
  session = await tv.evaluate(() => JSON.parse(localStorage.getItem('bingo-90:host:session')));
  await tv.locator('[data-lobby="settings"]').click();
  await tv.locator('[data-setting="cardsPerPlayer"] input[value="2"] + span').click();
  await tv.locator('[data-setting="tieWindowMs"] input[value="3000"] + span').click();
  await expect(tv.locator('[data-setting="cardsPerPlayer"] input[value="2"]')).toBeChecked();
});

test('diez jugadores se unen desde el enlace del QR y reciben cartones únicos', async () => {
  const joinPath = new URL(await tv.getAttribute('#lobby', 'data-join-url')).pathname;
  for (let i = 0; i < PLAYERS.length; i++) {
    const ctx = await browser.newContext({ ...devices[i % 2 ? 'Pixel 7' : 'iPhone 13'] });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${PLAYERS[i]}: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`${PLAYERS[i]}: ${m.text()}`); });
    await page.goto(joinPath);
    await page.getByLabel('¿Cómo te llamas?').fill(PLAYERS[i]);
    await page.locator(`[data-avatar="${AVATARS[i]}"]`).click();
    if (i < 2) await page.locator('[data-count="2"]').click();
    await page.getByRole('button', { name: 'Unirme a la partida' }).click();
    await expect(page.locator('.hello')).toHaveText(`¡Hola, ${PLAYERS[i]}!`);
    await expect(page.locator('.waiting')).toContainText('Esperando a que comience la partida');
    phones.push(page);
  }
  await expect(tv.locator('#lobby-roster li')).toHaveCount(10);
  await expect(tv.locator('#lobby-count')).toHaveText('10 / 30');
  const all = await Promise.all(phones.map(stateOf));
  expect(all[0].me.cards).toHaveLength(2);
  expect(all[2].me.cards).toHaveLength(1);
  const signatures = all.flatMap((s) => s.me.cards.map((c) => c.numbers.join(',')));
  expect(new Set(signatures).size).toBe(signatures.length);
  for (const s of all) {
    for (const c of s.me.cards) {
      expect(c.numbers).toHaveLength(15);
      c.grid.forEach((row) => expect(row.filter((n) => n != null)).toHaveLength(5));
    }
  }
});

test('el anfitrión expulsa a un jugador y cierra la sala', async () => {
  const nico = phones.pop();
  const nicoId = (await stateOf(nico)).me.id;
  const kick = tv.locator(`[data-kick="${nicoId}"]`);
  await kick.click({ force: true });
  await kick.click({ force: true });
  await expect(nico.getByText('Has salido de la sala')).toBeVisible();
  await expect(tv.locator('#lobby-roster li')).toHaveCount(9);
  await tv.getByRole('switch').check();
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  const late = await ctx.newPage();
  await late.goto(new URL(await tv.getAttribute('#lobby', 'data-join-url')).pathname);
  await late.getByLabel('¿Cómo te llamas?').fill('Llega tarde');
  await late.getByRole('button', { name: 'Unirme a la partida' }).click();
  await expect(late.locator('.error')).toContainText('cerrada');
  await tv.getByRole('switch').uncheck();
  await ctx.close();
});

test('las extracciones llegan a todos los móviles con la frase del locutor', async () => {
  await tv.getByRole('button', { name: /Comenzar partida/ }).click();
  await expect(tv.locator('#game')).toBeVisible();
  await Promise.all(phones.map((p) => expect(p.locator('#claim-bingo')).toBeVisible()));
  await rig([15]);
  await drawOnTv(1);
  await phonesSee(1);
  for (const p of phones) {
    await expect(p.locator('#last')).toContainText('15');
    await expect(p.locator('#phrase')).toHaveText('La niña bonita');
  }
  await expect(tv.locator('#ball-caption')).toHaveText('La niña bonita');
  const view = await phones[3].evaluate(() => JSON.stringify(window.__play.state));
  expect(view).not.toContain('"order"');
  const otherCard = (await stateOf(phones[4])).me.cards[0].id;
  expect(view).not.toContain(otherCard);
});

test('un jugador no puede controlar la partida', async () => {
  const results = await phones[1].evaluate(async () => {
    const s = window.__play.socket;
    const call = (ev, p) => new Promise((r) => s.emit(ev, p, r));
    return Promise.all([
      call('host:draw', {}), call('host:start', {}), call('host:newGame', {}), call('host:continue', {}),
      call('host:settings', { settings: { locked: true } }), call('host:resume', { code: window.__play.state.code, hostToken: 'x'.repeat(32) }),
    ]);
  });
  results.forEach((r) => expect(r.ok).toBe(false));
  expect((await engineOf(tv)).drawn).toHaveLength(1);
});

test('reclamación falsa: se avisa en la tele y solo el jugador ve lo que le falta', async () => {
  const sara = phones[6];
  await sara.locator('#claim-bingo').click();
  await expect(sara.getByText('Todavía no es bingo')).toBeVisible();
  await expect(sara.locator('.sheet .chips .ball-css').first()).toBeVisible();
  await expect(tv.locator('#claim-overlay')).toContainText('Sara ha cantado bingo');
  await expect(tv.locator('#claim-overlay')).toContainText('¡Pero todavía le falta algún número!');
  await expect(tv.locator('#claim-overlay .ball-css')).toHaveCount(0);
  await expect(phones[0].locator('.sheet .chips')).toHaveCount(0);
  await sara.getByRole('button', { name: 'Seguir jugando' }).click();
  await expect(sara.locator('#claim-bingo small')).toContainText('Espera');
  await expect(sara.locator('#claim-bingo')).toBeDisabled();
  await tv.locator('#claim-overlay [data-continue]').click();
  await expect(tv.locator('#claim-overlay')).toBeHidden();
});

test('marcado manual: hay que marcar los números para cantar línea', async () => {
  const pablo = phones[0];
  const card = (await stateOf(pablo)).me.cards[0];
  const row = card.grid[2].filter((n) => n != null);
  await rig(row);
  await drawOnTv(5);
  await phonesSee(6);
  // Nothing is marked automatically in manual mode.
  expect((await stateOf(pablo)).me.marks[card.id]).toEqual([]);
  await mark(pablo, card.id, row.slice(0, 4));
  await pablo.locator('#claim-line').click();
  await expect(pablo.getByText('Ya han salido, pero no los has marcado')).toBeVisible();
  await pablo.getByRole('button', { name: 'Seguir jugando' }).click();
  await tv.locator('#claim-overlay [data-continue]').click();
  await mark(pablo, card.id, row.slice(4));
  await pablo.waitForFunction(() => window.__play.state.me.cooldownUntil < Date.now(), null, { timeout: 12_000 });
  await pablo.waitForTimeout(600);
  await pablo.locator('#claim-line').click();
  await expect(tv.locator('#claim-overlay')).toContainText('Pablo canta');
  await expect(tv.locator('.celebration .line-title')).toBeVisible({ timeout: 10_000 });
  await expect(tv.locator('.celebration .celebrate-sub')).toHaveText('Pablo ha cantado línea');
  await expect(tv.locator('.celebration .win-card .row-win')).toHaveCount(5);
  await expect(pablo.getByText('¡Enhorabuena!')).toBeVisible();
  await expect(pablo.getByText('Has ganado la línea.')).toBeVisible();
  await expect(phones[2].locator('.p-toast')).toHaveText('Pablo ha ganado la línea.');
  await pablo.getByRole('button', { name: 'Seguir jugando' }).click();
  await tv.locator('[data-celebrate="continue"]').click();
  await expect(phones[3].locator('#claim-line')).toBeDisabled();
});

test('modo asistido: rechaza marcar números que no han salido', async () => {
  await tv.evaluate(() => window.__bingo.conn.call('host:settings', { settings: { marking: 'assisted' } }));
  const lucia = phones[3];
  await lucia.waitForFunction(() => window.__play.state.settings.marking === 'assisted');
  const s = await stateOf(lucia);
  const card = s.me.cards[0];
  const notDrawn = card.numbers.find((n) => !s.game.drawn.includes(n));
  await lucia.locator(`.card[data-card="${card.id}"] .cell[data-n="${notDrawn}"]`).tap();
  await expect(lucia.locator('.p-toast')).toContainText('todavía no ha salido');
  await expect(lucia.locator(`.card[data-card="${card.id}"] .cell[data-n="${notDrawn}"]`)).not.toHaveClass(/marked/);
});

test('reconexión: un jugador recupera sus cartones y marcas tras perder la conexión o recargar', async () => {
  const pablo = phones[0];
  const before = await stateOf(pablo);
  await pablo.context().setOffline(true);
  await pablo.evaluate(() => window.__play.socket.io.engine.close());
  await expect(pablo.locator('#conn-banner')).toBeVisible();
  await drawOnTv(1);
  await pablo.context().setOffline(false);
  await expect(pablo.locator('#conn-banner')).toBeHidden({ timeout: 15_000 });
  await pablo.waitForFunction((n) => window.__play.state.game.drawn.length === n, before.game.drawn.length + 1);
  await pablo.reload();
  await expect(pablo.locator('#claim-bingo')).toBeVisible();
  const after = await stateOf(pablo);
  expect(after.me.cards.map((c) => c.id)).toEqual(before.me.cards.map((c) => c.id));
  expect(after.me.marks).toEqual(before.me.marks);
  expect(after.game.drawn).toHaveLength(before.game.drawn.length + 1);
});

test('modo automático y empate: dos jugadores cantan bingo con la misma bola', async () => {
  await tv.evaluate(() => window.__bingo.conn.call('host:settings', { settings: { marking: 'auto' } }));
  const drawn = new Set((await engineOf(tv)).drawn);
  const states = await Promise.all(phones.map(stateOf));
  let pair = null;
  for (let i = 0; i < phones.length && !pair; i++) {
    for (let j = i + 1; j < phones.length && !pair; j++) {
      const ci = states[i].me.cards[0];
      const cj = states[j].me.cards[0];
      const shared = ci.numbers.find((n) => cj.numbers.includes(n) && !drawn.has(n));
      if (shared) pair = { i, j, ca: ci, cb: cj, shared };
    }
  }
  expect(pair).not.toBeNull();
  const { ca, cb, shared } = pair;
  const [a, b] = [phones[pair.i], phones[pair.j]];
  const [nameA, nameB] = [states[pair.i].me.name, states[pair.j].me.name];
  const bystander = phones.find((_, k) => k !== pair.i && k !== pair.j);
  const rest = [...new Set([...ca.numbers, ...cb.numbers])].filter((n) => n !== shared && !drawn.has(n));
  await rig([...rest, shared]);
  await drawOnTv(rest.length);
  // Automatic marking: the phones mark drawn numbers by themselves.
  await a.waitForFunction(([id, n]) => window.__play.state.me.marks[id].length === n, [ca.id, ca.numbers.filter((n) => drawn.has(n) || rest.includes(n)).length]);
  await expect(a.locator(`.card[data-card="${ca.id}"] .cell.marked`)).toHaveCount(14);
  await drawOnTv(1);
  await expect(a.locator(`.card[data-card="${ca.id}"] .cell.marked`)).toHaveCount(15);
  await a.locator('#claim-bingo').click();
  await b.waitForTimeout(500);
  await b.locator('#claim-bingo').click();
  await expect(tv.locator('.celebration .bingo-title')).toBeVisible({ timeout: 15_000 });
  await expect(tv.locator('.celebration .winner-name')).toHaveCount(2);
  await expect(tv.locator('.celebration .celebrate-sub')).toHaveText(`${nameA} y ${nameB} se reparten el premio`);
  await expect(a.getByText('Has ganado el bingo.')).toBeVisible();
  await expect(a.getByText(`Empate con ${nameB}.`)).toBeVisible();
  await expect(bystander.locator('.p-toast')).toHaveText(`${nameA} y ${nameB} han ganado el bingo.`);
  await expect(bystander.locator('.finished')).toContainText(`¡Bingo de ${nameA} y ${nameB}!`);
});

test('reinicio: nueva partida con cartones nuevos para todos', async () => {
  const before = await Promise.all(phones.map(stateOf));
  await tv.locator('[data-celebrate="new"]').click();
  await expect(tv.locator('#lobby')).toBeVisible();
  await Promise.all(phones.map((p) => expect(p.locator('.waiting')).toBeVisible()));
  const after = await Promise.all(phones.map(stateOf));
  after.forEach((s, i) => {
    expect(s.me.cards.map((c) => c.id)).not.toEqual(before[i].me.cards.map((c) => c.id));
    expect(s.me.cards).toHaveLength(before[i].me.cards.length);
    expect(s.game.drawn).toEqual([]);
  });
  await tv.getByRole('button', { name: /Comenzar partida/ }).click();
  await expect(tv.locator('#game')).toBeVisible();
  await drawOnTv(1);
  await phonesSee(1);
  expect((await stateOf(phones[0])).game.gameNumber).toBe(2);
});

test('sin errores en la consola de ningún dispositivo', async () => {
  // The reconnection test cuts the network on purpose; the browser logs that failed socket itself.
  const real = errors.filter((e) => !e.includes('ERR_INTERNET_DISCONNECTED'));
  expect(real).toEqual([]);
});
