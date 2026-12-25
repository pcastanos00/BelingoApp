import { test, expect } from '@playwright/test';

const FAST = { speech: false, animations: false };

async function boot(page, settings = FAST, game = null) {
  await page.addInitScript(([s, g]) => {
    if (sessionStorage.getItem('booted')) return;
    sessionStorage.setItem('booted', '1');
    localStorage.clear();
    localStorage.setItem('bingo-90:settings', JSON.stringify(s));
    if (g) localStorage.setItem('bingo-90:game', JSON.stringify(g));
  }, [settings, game]);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/?offline');
  return errors;
}

const drawnCount = (page) => page.evaluate(() => window.__bingo.engine.drawn.length);
const idle = (page) => page.waitForFunction(() => !window.__bingo.debug().busy);

async function startGame(page) {
  await page.getByRole('button', { name: 'Nueva partida' }).click();
  await page.locator('[data-mode="physical"]').click();
  await expect(page.locator('#game')).toBeVisible();
  await expect(page.locator('#line-btn')).toBeDisabled();
  await expect(page.locator('#bingo-btn')).toBeDisabled();
  await expect(page.locator('#repeat-btn')).toBeDisabled();
  await expect(page.locator('#history-btn')).toBeDisabled();
  await expect(page.locator('#restart-btn')).toBeDisabled();
}

async function drawN(page, n) {
  for (let i = 0; i < n; i++) {
    const before = await drawnCount(page);
    await page.keyboard.press('Space');
    await page.waitForFunction((b) => window.__bingo.engine.drawn.length === b + 1 && !window.__bingo.debug().busy, before);
  }
}

test('juega una extracción completa sin errores de consola', async ({ page }) => {
  const errors = await boot(page, { speech: false });
  await startGame(page);
  await page.getByRole('button', { name: /Extraer bola/ }).click();
  await idle(page);
  const n = await page.evaluate(() => window.__bingo.engine.last);
  await expect(page.locator('#g-count')).toHaveText('1');
  await expect(page.locator('#g-remaining')).toHaveText('89');
  await expect(page.locator('#line-btn')).toBeEnabled();
  await expect(page.locator('#bingo-btn')).toBeEnabled();
  await expect(page.locator('#repeat-btn')).toBeEnabled();
  await expect(page.locator('#history-btn')).toBeEnabled();
  await expect(page.locator('#restart-btn')).toBeEnabled();
  await expect(page.getByRole('listitem', { name: `${n}, extraído` })).toHaveClass(/last/);
  expect(errors).toEqual([]);
});

test('evita dobles pulsaciones durante la extracción', async ({ page }) => {
  await boot(page, { speech: false });
  await startGame(page);
  await page.keyboard.press('Space');
  await page.keyboard.press('Space');
  await page.getByRole('button', { name: /Extray/ }).click({ force: true }).catch(() => {});
  await idle(page);
  await page.waitForTimeout(400);
  expect(await drawnCount(page)).toBe(1);
});

test('recupera la partida tras recargar el navegador', async ({ page }) => {
  await boot(page);
  await startGame(page);
  await drawN(page, 3);
  const drawn = await page.evaluate(() => [...window.__bingo.engine.drawn]);
  await page.reload();
  await page.getByRole('button', { name: /Continuar partida/ }).click();
  await expect(page.locator('#g-count')).toHaveText('3');
  for (const n of drawn) await expect(page.getByRole('listitem', { name: `${n}, extraído` })).toBeVisible();
  await expect(page.locator('#recent .ball-css')).toHaveCount(2);
});

test('modo automático: extrae solo, se pausa con Espacio y también en mitad de una extracción', async ({ page }) => {
  await boot(page, { ...FAST, autoInterval: 3 });
  await startGame(page);
  await page.keyboard.press('a');
  await expect(page.locator('#mode-chip')).toContainText('Automático');
  await page.waitForFunction(() => window.__bingo.engine.drawn.length >= 2, null, { timeout: 12000 });
  await page.keyboard.press('Space');
  await expect(page.locator('#mode-chip')).toContainText('en pausa');
  const paused = await drawnCount(page);
  await page.waitForTimeout(4000);
  expect(await drawnCount(page)).toBe(paused);

  await page.evaluate(() => { window.__bingo.settings.animations = true; });
  await page.keyboard.press('Space');
  await page.waitForFunction(() => window.__bingo.engine.phase === 'extrayendo', null, { timeout: 6000 });
  await expect(page.locator('#draw-label')).toHaveText('Pausar');
  await page.locator('#draw-btn').click();
  await expect(page.locator('#mode-chip')).toContainText('en pausa');
  await idle(page);
  const after = await drawnCount(page);
  await page.waitForTimeout(4000);
  expect(await drawnCount(page)).toBe(after);
});

test('comprueba una línea: detecta números pendientes y concede la correcta', async ({ page }) => {
  await boot(page);
  await startGame(page);
  await drawN(page, 5);
  const { drawn, pending } = await page.evaluate(() => ({ drawn: [...window.__bingo.engine.drawn], pending: window.__bingo.engine.pending[0] }));
  await page.keyboard.press('l');
  await page.getByRole('tab', { name: /Introducir/ }).click();
  const inputs = page.locator('[data-num]');
  await expect(inputs).toHaveCount(5);
  const wrong = [...drawn.slice(0, 4), pending];
  for (let i = 0; i < 5; i++) await inputs.nth(i).fill(String(wrong[i]));
  await page.getByRole('button', { name: 'Comprobar' }).click();
  await expect(page.locator('.verdict.bad')).toContainText(String(pending));
  await inputs.nth(4).fill(String(drawn[4]));
  await page.getByRole('button', { name: 'Comprobar' }).click();
  await expect(page.locator('.verdict.ok')).toBeVisible();
  await page.getByRole('button', { name: /Conceder línea/ }).click();
  await expect(page.locator('.celebration .line-title')).toBeVisible();
  await page.getByRole('button', { name: /Continuar partida/ }).click();
  await expect(page.locator('#g-line-flag')).toBeVisible();
  await expect(page.locator('#line-btn')).toBeDisabled();
});

test('comprueba un bingo por número de cartón y muestra el resultado final', async ({ page }) => {
  await boot(page);
  await page.getByRole('button', { name: 'Generador de cartones' }).click();
  await expect(page.locator('.a4 .pc').first()).toBeVisible();
  const card = await page.evaluate(() => JSON.parse(localStorage.getItem('bingo-90:cards:last'))[0]);
  await page.getByRole('button', { name: 'Volver' }).click();
  await startGame(page);
  await page.evaluate((nums) => {
    const e = window.__bingo.engine;
    e.state.order = [...nums, ...e.state.order.filter((n) => !nums.includes(n))];
  }, card.numbers);
  await drawN(page, 14);
  await page.keyboard.press('b');
  await page.getByLabel('Número de cartón').fill(card.id);
  await page.keyboard.press('Enter');
  await expect(page.locator('.verdict.bad')).toBeVisible();
  await page.getByRole('button', { name: 'Volver a la partida' }).click();
  await drawN(page, 1);
  await page.keyboard.press('b');
  await page.getByLabel('Número de cartón').fill(card.id.toLowerCase());
  await page.keyboard.press('Enter');
  await expect(page.locator('.verdict.ok')).toBeVisible();
  await page.getByRole('button', { name: /Conceder bingo/ }).click();
  await expect(page.locator('.celebration .bingo-title')).toBeVisible();
  await expect(page.locator('.results')).toContainText('15');
  await page.locator('[data-celebrate="new"]').click();
  await expect(page.locator('#g-count')).toHaveText('0');
  await expect(page.locator('#g-num')).toHaveText('2');
});

test('funciona sin WebGL y sin síntesis de voz', async ({ page }) => {
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      return /webgl/.test(type) ? null : orig.call(this, type, ...rest);
    };
    delete window.speechSynthesis;
    window.SpeechSynthesisUtterance = undefined;
  });
  const errors = await boot(page, { speech: true });
  await expect(page.locator('#home-drum .fb-drum')).toBeVisible();
  await startGame(page);
  await drawN(page, 2);
  await expect(page.locator('#stage-3d .fb-hero')).toBeVisible();
  expect(errors).toEqual([]);
});

test('guarda la configuración y la recupera', async ({ page }) => {
  await boot(page);
  await page.getByRole('button', { name: 'Configuración' }).first().click();
  const drawer = page.getByRole('complementary', { name: 'Configuración' });
  await drawer.getByText('10 s').click();
  await drawer.getByText('Contraste').click();
  await page.keyboard.press('Escape');
  await page.reload();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('bingo-90:settings')));
  expect(saved).toMatchObject({ autoInterval: 10, theme: 'contraste' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'contraste');
});

test('genera cartones y series para imprimir', async ({ page }) => {
  await boot(page);
  await page.getByRole('button', { name: 'Generador de cartones' }).click();
  await expect(page.locator('.a4')).toHaveCount(3);
  await page.getByLabel('Número de cartones').fill('10');
  await page.getByLabel('Número de cartones').press('Enter');
  await expect(page.locator('.a4 .pc')).toHaveCount(10);
  await page.getByText('Series de 6').click();
  await expect(page.getByLabel('Número de cartones')).toHaveValue('12');
  await page.getByRole('radiogroup', { name: 'Cartones por hoja' }).getByText('Ahorro').click();
  await expect(page.locator('.a4')).toHaveCount(2);
  await expect(page.locator('.a4 .pc')).toHaveCount(12);
  await expect(page.locator('#cg-summary')).toContainText('12 cartones · 2 series · 2 hojas A4');
  const cards = await page.evaluate(() => JSON.parse(localStorage.getItem('bingo-90:cards:last')));
  const nums = cards.slice(0, 6).flatMap((c) => c.numbers).sort((a, b) => a - b);
  expect(nums).toEqual(Array.from({ length: 90 }, (_, i) => i + 1));
  await page.getByLabel('Título del cartón').fill('Bingo de Nochebuena');
  await expect(page.locator('.a4 .pc header b').first()).toHaveText('Bingo de Nochebuena');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar PDF' }).click()]);
  expect(download.suggestedFilename()).toBe('cartones-belingo-12.pdf');
});

test('los atajos no interfieren con los campos de texto', async ({ page }) => {
  await boot(page);
  await startGame(page);
  await drawN(page, 1);
  await page.keyboard.press('b');
  const field = page.getByLabel('Número de cartón');
  await field.fill('');
  await field.type('ABL H');
  await expect(field).toHaveValue('ABL H');
  expect(await drawnCount(page)).toBe(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.dlg-backdrop')).toBeHidden();
});
