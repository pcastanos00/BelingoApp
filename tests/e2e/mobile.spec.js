import { test, expect, devices } from '@playwright/test';

test('el host móvil cabe en 390 x 664 sin perder acciones', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem('bingo-90:settings', JSON.stringify({ speech: false }));
  });
  await page.goto('/host?offline');
  await expect(page.getByRole('button', { name: 'Nueva partida' })).toBeInViewport();
  await page.getByRole('button', { name: 'Nueva partida' }).click();
  await expect(page.locator('[data-mode="physical"]')).toBeInViewport();
  await expect(page.locator('[data-mode="digital"]')).toBeInViewport();
  await expect(page.locator('[data-mode="both"]')).toBeInViewport();
  await page.locator('[data-mode="physical"]').click();
  await expect(page.locator('#draw-btn')).toBeInViewport();
  await expect(page.locator('.controls')).toBeInViewport();
  await page.getByRole('button', { name: 'Pausar partida' }).click();
  await expect(page.getByRole('button', { name: 'Reanudar partida' })).toBeVisible();
  await page.getByRole('button', { name: 'Reanudar partida' }).click();
  const layout = await page.evaluate(() => {
    const rect = (selector) => {
      const r = document.querySelector(selector).getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, height: r.height };
    };
    return { stage: rect('.stage'), board: rect('.board'), controls: rect('.controls') };
  });
  expect(layout.board.height).toBeGreaterThan(280);
  expect(layout.board.top).toBeGreaterThanOrEqual(layout.stage.bottom);
  expect(layout.controls.top).toBeGreaterThanOrEqual(layout.board.bottom);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('la sala de espera del host ocupa una columna y muestra un QR grande', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem('bingo-90:settings', JSON.stringify({ speech: false }));
  });
  await page.goto('/host');
  await page.getByRole('button', { name: 'Nueva partida' }).click();
  await page.locator('[data-mode="digital"]').click();
  await expect(page.locator('#lobby')).toBeVisible();
  const layout = await page.evaluate(() => {
    const rect = (selector) => {
      const r = document.querySelector(selector).getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    };
    return { join: rect('.lobby-join'), players: rect('.lobby-players'), qr: rect('.lobby-join .qr-card') };
  });
  expect(layout.join.width).toBeGreaterThan(350);
  expect(layout.players.width).toBeGreaterThan(350);
  expect(layout.players.y).toBeGreaterThan(layout.join.y + 200);
  expect(layout.qr.width).toBeGreaterThan(170);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('el jugador puede unirse sin bajar y entra con la carta bajo la cabecera', async ({ browser }) => {
  const host = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  await host.goto('/host');
  await host.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('bingo-90:settings', JSON.stringify({ speech: false }));
  });
  await host.reload();
  await host.getByRole('button', { name: 'Nueva partida' }).click();
  await host.locator('[data-mode="digital"]').click();
  await expect(host.locator('#lobby')).toBeVisible();
  await host.getByRole('button', { name: 'Ajustes', exact: true }).click();
  await host.locator('[data-setting="cardsPerPlayer"] input[value="2"] + span').click();
  const path = new URL(await host.locator('#lobby').getAttribute('data-join-url')).pathname;

  const mobile = await browser.newPage({ ...devices['iPhone 13'], deviceScaleFactor: 1 });
  await mobile.goto(path);
  await mobile.getByLabel('¿Cómo te llamas?').fill('Pablo');
  await mobile.locator('[data-avatar="gato"]').click();
  await mobile.locator('[data-count="1"]').click();
  await expect(mobile.getByRole('button', { name: 'Unirme a la partida' })).toBeInViewport();
  await mobile.getByRole('button', { name: 'Unirme a la partida' }).click();
  await expect(mobile.locator('.v-wait')).toBeVisible();
  expect(await mobile.evaluate(() => scrollY)).toBe(0);

  await host.getByRole('button', { name: /Comenzar partida/ }).click();
  await expect(mobile.locator('.v-game')).toBeVisible();
  await expect(mobile.locator('.claim-bar')).toBeInViewport();
  const positions = await mobile.evaluate(() => {
    const header = document.querySelector('.g-head').getBoundingClientRect();
    const card = document.querySelector('.cards .card').getBoundingClientRect();
    return { headerBottom: header.bottom, cardTop: card.top, scrollY };
  });
  expect(positions.scrollY).toBe(0);
  expect(positions.cardTop).toBeGreaterThanOrEqual(positions.headerBottom - 1);
});
