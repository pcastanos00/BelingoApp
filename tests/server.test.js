import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { io } from 'socket.io-client';

const PORT = 5187;
const URL = `http://127.0.0.1:${PORT}`;
let server;
const sockets = [];

function connect() {
  const s = io(URL, { transports: ['websocket'], forceNew: true });
  sockets.push(s);
  return new Promise((resolve) => s.on('connect', () => resolve(s)));
}
const call = (s, ev, payload = {}) => new Promise((resolve) => s.emit(ev, payload, resolve));
const nextEvent = (s, ev, pred = () => true) => new Promise((resolve) => {
  const h = (d) => { if (pred(d)) { s.off(ev, h); resolve(d); } };
  s.on(ev, h);
});

async function rig(host, next) {
  const res = await fetch(`${URL}/api/test/rig`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: host.code, hostToken: host.token, next }),
  });
  expect(res.ok).toBe(true);
}

async function drawReveal(host) {
  const d = await call(host.s, 'host:draw');
  expect(d.ok).toBe(true);
  await call(host.s, 'host:reveal', { number: d.number, phrase: 'frase de prueba' });
  return d.number;
}

async function setup({ players = 2, cards = 2, marking = 'manual', tieWindowMs = 300 } = {}) {
  const s = await connect();
  const created = await call(s, 'host:create', { cardMode: 'digital' });
  const host = { s, code: created.code, token: created.hostToken };
  await call(s, 'host:settings', { settings: { cardsPerPlayer: 6, marking, tieWindowMs } });
  const list = [];
  for (let i = 0; i < players; i++) {
    const ps = await connect();
    const j = await call(ps, 'player:join', { code: host.code, name: `Jugador ${i + 1}`, avatar: 'gato', cards });
    expect(j.ok).toBe(true);
    list.push({ s: ps, token: j.token, id: j.playerId, state: j.state });
  }
  await call(s, 'host:start');
  return { host, players: list };
}

beforeAll(async () => {
  server = spawn(process.execPath, ['server/index.js', '--test'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'pipe' });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('server timeout')), 20000);
    server.stdout.on('data', (d) => { if (String(d).includes('BELINGO 90')) { clearTimeout(t); resolve(); } });
  });
}, 30000);

afterAll(() => {
  sockets.forEach((s) => s.close());
  server?.kill();
});

describe('servidor multijugador', () => {
  it('reparte cartones únicos y nunca envía bolas futuras ni cartones ajenos', async () => {
    const { host, players } = await setup({ players: 3, cards: 3 });
    const all = players.flatMap((p) => p.state.me.cards.map((c) => c.numbers.join(',')));
    expect(new Set(all).size).toBe(9);
    const viewP = nextEvent(players[0].s, 'state', (v) => v.game.drawn.length === 1);
    const n = await drawReveal(host);
    const view = await viewP;
    expect(view.game.drawn).toEqual([n]);
    expect(JSON.stringify(view)).not.toContain('"order"');
    expect(view.me.cards).toHaveLength(3);
    expect(JSON.stringify(view)).not.toContain(players[1].state.me.cards[0].id);
  });

  it('solo publica la bola cuando la televisión la ha mostrado', async () => {
    const { host, players } = await setup({ players: 1 });
    const d = await call(host.s, 'host:draw');
    const ballSeen = nextEvent(players[0].s, 'ball');
    const resume = await call(players[0].s, 'player:resume', { code: host.code, token: players[0].token });
    expect(resume.state.game.drawn).toEqual([]);
    await call(host.s, 'host:reveal', { number: d.number, phrase: 'la niña bonita' });
    const ball = await ballSeen;
    expect(ball).toMatchObject({ number: d.number, index: 1, phrase: 'la niña bonita' });
  });

  it('impide controlar la partida desde una sesión de jugador', async () => {
    const { host, players } = await setup({ players: 1 });
    for (const ev of ['host:draw', 'host:start', 'host:newGame', 'host:kick', 'host:continue', 'host:settings']) {
      const r = await call(players[0].s, ev, { playerId: players[0].id, settings: { locked: true } });
      expect(r.ok).toBe(false);
    }
    const stolen = await call(players[0].s, 'host:resume', { code: host.code, hostToken: 'x'.repeat(32) });
    expect(stolen.ok).toBe(false);
  });

  it('rechaza reclamaciones falsas, aplica espera e informa solo al jugador de lo que falta', async () => {
    const { host, players } = await setup({ players: 2 });
    await drawReveal(host);
    const hostSaw = nextEvent(host.s, 'claim', (c) => c.valid === false);
    const r = await call(players[0].s, 'player:claim', { kind: 'bingo' });
    expect(r).toMatchObject({ ok: false, reason: 'invalid' });
    expect(r.missing.length).toBeGreaterThan(0);
    const seen = await hostSaw;
    expect(seen).toMatchObject({ kind: 'bingo', name: 'Jugador 1' });
    expect(seen.missing).toBeUndefined();
    const again = await call(players[0].s, 'player:claim', { kind: 'bingo' });
    expect(again.reason).toBe('cooldown');
    expect((await call(host.s, 'host:draw')).ok).toBe(false);
    expect((await call(host.s, 'host:continue')).ok).toBe(true);
    expect((await call(host.s, 'host:draw')).ok).toBe(true);
  });

  it('modo asistido: no deja marcar números que no han salido', async () => {
    const { host, players } = await setup({ players: 1, marking: 'assisted' });
    const card = players[0].state.me.cards[0];
    await rig(host, [card.numbers[0]]);
    await drawReveal(host);
    const ok = await call(players[0].s, 'player:mark', { cardId: card.id, number: card.numbers[0], marked: true });
    expect(ok.ok).toBe(true);
    const bad = await call(players[0].s, 'player:mark', { cardId: card.id, number: card.numbers[1], marked: true });
    expect(bad).toMatchObject({ ok: false, reason: 'not-drawn' });
  });

  it('valida una línea con marcas manuales y exige haberlas marcado', async () => {
    const { host, players } = await setup({ players: 2 });
    const p = players[0];
    const card = p.state.me.cards[0];
    const row = card.grid[0].filter((n) => n != null);
    await rig(host, row);
    for (let i = 0; i < 5; i++) await drawReveal(host);
    const unmarked = await call(p.s, 'player:claim', { kind: 'line' });
    expect(unmarked.reason).toBe('invalid');
    expect(unmarked.unmarked).toHaveLength(5);
    await call(host.s, 'host:continue');
    for (const n of row) await call(p.s, 'player:mark', { cardId: card.id, number: n, marked: true, eid: `m${n}` });
    // Duplicate request ids are answered from cache instead of being applied twice.
    await call(p.s, 'player:mark', { cardId: card.id, number: row[0], marked: true, eid: `m${row[0]}` });
    const prizeHost = nextEvent(host.s, 'prize');
    const prizeOther = nextEvent(players[1].s, 'prize');
    await new Promise((r) => setTimeout(r, 8100));
    const claim = await call(p.s, 'player:claim', { kind: 'line' });
    expect(claim).toMatchObject({ ok: true, pending: true });
    const ph = await prizeHost;
    expect(ph.winners[0]).toMatchObject({ name: 'Jugador 1', cardId: card.id, row: 0 });
    expect(ph.winners[0].grid).toEqual(card.grid);
    const po = await prizeOther;
    expect(po.winners[0].name).toBe('Jugador 1');
    expect(po.winners[0].grid).toBeUndefined();
    const late = await call(players[1].s, 'player:claim', { kind: 'line' });
    expect(late.reason).toBe('closed');
  }, 20000);

  it('admite empates en la ventana configurada y cierra el bingo con todos los ganadores', async () => {
    const { host, players } = await setup({ players: 3, cards: 1, marking: 'auto', tieWindowMs: 1500 });
    const [a, b] = players;
    const ca = a.state.me.cards[0];
    const cb = b.state.me.cards[0];
    const shared = ca.numbers.find((n) => cb.numbers.includes(n));
    const rest = [...new Set([...ca.numbers, ...cb.numbers])].filter((n) => n !== shared);
    await rig(host, [...rest, shared]);
    for (let i = 0; i < rest.length + 1; i++) await drawReveal(host);
    const prize = nextEvent(host.s, 'prize', (p) => p.kind === 'bingo');
    expect((await call(a.s, 'player:claim', { kind: 'bingo' })).ok).toBe(true);
    await new Promise((r) => setTimeout(r, 400));
    expect((await call(b.s, 'player:claim', { kind: 'bingo' })).ok).toBe(true);
    const result = await prize;
    expect(result.winners.map((w) => w.name).sort()).toEqual(['Jugador 1', 'Jugador 2']);
    expect(result.stats.balls).toBe(rest.length + 1);
    const view = await call(players[2].s, 'player:resume', { code: host.code, token: players[2].token });
    expect(view.state.status).toBe('finished');
  }, 15000);

  it('recupera los cartones al reconectar y reparte nuevos al reiniciar', async () => {
    const { host, players } = await setup({ players: 1, cards: 2 });
    const before = players[0].state.me.cards.map((c) => c.id);
    players[0].s.disconnect();
    const s2 = await connect();
    const res = await call(s2, 'player:resume', { code: host.code, token: players[0].token });
    expect(res.state.me.cards.map((c) => c.id)).toEqual(before);
    await call(host.s, 'host:newGame', { cardMode: 'digital' });
    const after = await call(s2, 'player:resume', { code: host.code, token: players[0].token });
    expect(after.state.status).toBe('lobby');
    expect(after.state.me.cards.map((c) => c.id)).not.toEqual(before);
    expect(after.state.me.cards).toHaveLength(2);
  });

  it('el anfitrión puede expulsar y cerrar la sala', async () => {
    const { host, players } = await setup({ players: 1 });
    const kicked = nextEvent(players[0].s, 'kicked');
    expect((await call(host.s, 'host:kick', { playerId: players[0].id })).ok).toBe(true);
    await kicked;
    expect((await call(players[0].s, 'player:resume', { code: host.code, token: players[0].token })).ok).toBe(false);
    await call(host.s, 'host:settings', { settings: { locked: true } });
    const s = await connect();
    const j = await call(s, 'player:join', { code: host.code, name: 'Tarde', avatar: 'oso', cards: 1 });
    expect(j).toMatchObject({ ok: false });
  });
});
