import express from 'express';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { Server } from 'socket.io';
import QRCode from 'qrcode';
import { Store } from './store.js';
import { Room, makeRoomCode } from './room.js';
import { lanAddresses } from './network.js';
import { publicOrigin } from './origin.js';
import { createSocketRateLimiter } from './rateLimit.js';

const argv = process.argv.slice(2);
const PROD = argv.includes('--prod') || process.env.NODE_ENV === 'production';
const TEST = argv.includes('--test') || process.env.BINGO_TEST === '1';
const PORT = Number(process.env.PORT || (TEST ? 5174 : 5173));
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const DB_FILE = process.env.BINGO_DB || (TEST ? ':memory:' : path.join(DATA_DIR, 'bingo.sqlite'));

const store = new Store(DB_FILE);
const app = express();
if (process.env.TRUST_PROXY === '1' || PROD) app.set('trust proxy', 1);
const httpServer = createServer(app);
const io = new Server(httpServer, { destroyUpgrade: false, pingInterval: 10000, pingTimeout: 8000, maxHttpBufferSize: 1e5 });
const rooms = new Map();

/* ---------- Persistence & broadcasting ---------- */

const pendingSaves = new Map();
const hooks = {
  persist(room) {
    if (pendingSaves.has(room.code)) return;
    pendingSaves.set(room.code, setTimeout(() => { pendingSaves.delete(room.code); store.saveRoom(room); }, 40));
  },
  savePlayer: (room, p) => store.savePlayer(room, p),
  deletePlayer: (id) => store.deletePlayer(id),
  saveCards: (room, p, deal) => store.saveCards(room, p, deal),
  saveGame: (room) => store.saveGame(room),
  onReveal(room, ball) {
    emitPlayers(room, 'ball', ball);
    emitHost(room, 'ball', ball);
    sync(room);
  },
  onClaim(room, { player, kind, valid, at }) {
    const who = { playerId: player.id, name: player.name, avatar: player.avatar };
    emitHost(room, 'claim', { kind, valid, at, ...who });
    emitPlayers(room, 'claim', { kind, ...who });
    sync(room);
  },
  onPrize(room, kind) {
    const s = room.engine.state;
    const stats = { balls: room.revealed, startedAt: s.startedAt, finishedAt: s.finishedAt || Date.now(), gameNumber: s.gameNumber };
    emitHost(room, 'prize', { kind, ...room.publicPrize(kind, { forHost: true }), stats });
    emitPlayers(room, 'prize', { kind, ...room.publicPrize(kind), stats });
    sync(room);
  },
};

function emitHost(room, event, payload) {
  io.to(`host:${room.code}`).emit(event, { id: room.next(), ...payload });
}
function emitPlayers(room, event, payload) {
  io.to(`players:${room.code}`).emit(event, { id: room.next(), ...payload });
}
/** Sends every participant its own view of the room. */
function sync(room) {
  io.to(`host:${room.code}`).emit('state', room.hostView());
  for (const p of room.players.values()) {
    if (p.sockets.size) io.to(`player:${p.id}`).emit('state', room.playerView(p));
  }
}

for (const saved of store.loadRooms()) {
  try { rooms.set(saved.code, new Room(saved, hooks)); } catch (e) { console.warn('No se pudo recuperar la sala', saved.code, e.message); }
}

/* ---------- HTTP ---------- */

app.disable('x-powered-by');
app.use(express.json({ limit: '20kb' }));
app.use((_req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  });
  next();
});

app.get('/api/health', (_req, res) => res.json({ ok: true, multiplayer: true, public: PROD }));

app.get('/api/network', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ port: PORT, addresses: lanAddresses(), publicOrigin: publicOrigin(req) });
});

app.get('/api/qr', async (req, res) => {
  const text = String(req.query.text || '');
  if (!/^https?:\/\/[^\s<>"]{1,200}$/.test(text)) return res.status(400).send('URL no válida');
  const svg = await QRCode.toString(text, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0b1d36', light: '#ffffff' } });
  res.type('image/svg+xml').set('Cache-Control', 'no-store').send(svg);
});

app.get('/api/room/:code', (req, res) => {
  const room = rooms.get(String(req.params.code).toUpperCase());
  if (!room) return res.status(404).json({ ok: false });
  res.json({ ok: true, ...room.lobbyInfo() });
});

if (TEST) {
  // Test-only: fixes the upcoming draw order so multiplayer scenarios are deterministic.
  app.post('/api/test/rig', (req, res) => {
    const room = rooms.get(req.body?.code);
    if (!room || !room.isHost(req.body?.hostToken) || !Array.isArray(req.body.next)) return res.status(403).json({ ok: false });
    const s = room.engine.state;
    const drawn = new Set(s.drawn);
    const next = [...new Set(req.body.next.filter((n) => Number.isInteger(n) && n >= 1 && n <= 90 && !drawn.has(n)))];
    s.order = [...s.drawn, ...next, ...s.order.filter((n) => !drawn.has(n) && !next.includes(n))];
    res.json({ ok: true });
  });
}

const html = { host: 'index.html', play: 'play.html' };
let vite = null;
async function sendPage(file, req, res, next) {
  try {
    if (PROD) return res.sendFile(path.join(ROOT, 'dist', file));
    const raw = await readFile(path.join(ROOT, file), 'utf8');
    res.type('html').send(await vite.transformIndexHtml(req.originalUrl, raw));
  } catch (e) { next(e); }
}
app.get(['/', '/host'], (req, res, next) => sendPage(html.host, req, res, next));
app.get(['/play', '/join/:code'], (req, res, next) => sendPage(html.play, req, res, next));

if (PROD) {
  app.use(express.static(path.join(ROOT, 'dist'), { index: false, maxAge: '7d' }));
} else {
  const { createServer: createVite } = await import('vite');
  vite = await createVite({ root: ROOT, appType: 'custom', server: { middlewareMode: true, hmr: { server: httpServer } } });
  app.use(vite.middlewares);
}

/* ---------- Sockets ---------- */

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const isCode = (v) => typeof v === 'string' && /^[A-Z0-9]{6}$/.test(v.toUpperCase());

/** Wraps a handler with payload validation, duplicate-request detection and error isolation. */
function on(socket, event, fn) {
  socket.on(event, async (payload, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    if (!socket.data.checkRate?.()) return reply({ ok: false, error: 'Demasiadas acciones seguidas. Espera un momento.' });
    if (!isObj(payload)) return reply({ ok: false, error: 'Datos no válidos.' });
    const eid = typeof payload.eid === 'string' && payload.eid.length <= 64 ? payload.eid : null;
    const cache = socket.data.recent?.();
    if (eid && cache?.has(eid)) return reply(cache.get(eid));
    try {
      const result = (await fn(payload)) ?? { ok: true };
      if (eid && cache) {
        cache.set(eid, result);
        if (cache.size > 300) cache.delete(cache.keys().next().value);
      }
      reply(result);
    } catch (e) {
      console.error(`[${event}]`, e);
      reply({ ok: false, error: 'Error interno del servidor.' });
    }
  });
}

function attachHost(socket, room) {
  socket.data.role = 'host';
  socket.data.room = room;
  socket.data.recent = () => room.hostRecent;
  socket.join(`host:${room.code}`);
}

function attachPlayer(socket, room, player) {
  socket.data.role = 'player';
  socket.data.room = room;
  socket.data.player = player;
  socket.data.recent = () => player.recent;
  player.sockets.add(socket.id);
  player.connected = true;
  player.lastSeen = Date.now();
  socket.join([`players:${room.code}`, `player:${player.id}`]);
}

io.on('connection', (socket) => {
  socket.data.checkRate = createSocketRateLimiter()(socket);
  socket.data.recent = () => null;
  const hostRoom = () => (socket.data.role === 'host' ? socket.data.room : null);
  const asHost = (fn) => (payload) => {
    const room = hostRoom();
    if (!room) return { ok: false, error: 'Solo el anfitrión puede hacer esto.' };
    return fn(room, payload);
  };
  const asPlayer = (fn) => (payload) => {
    const { room, player } = socket.data;
    if (socket.data.role !== 'player' || !room || !room.players.has(player?.id)) return { ok: false, error: 'No estás en ninguna sala.' };
    return fn(room, player, payload);
  };

  /* Host */
  on(socket, 'host:create', ({ cardMode }) => {
    if (rooms.size >= 500) return { ok: false, error: 'El servidor está lleno. Prueba dentro de unos minutos.' };
    let code;
    do { code = makeRoomCode(); } while (rooms.has(code));
    const room = new Room({ code, hostToken: randomBytes(24).toString('base64url') }, hooks);
    if (typeof cardMode === 'string') room.updateSettings({ cardMode });
    rooms.set(code, room);
    store.saveRoom(room);
    attachHost(socket, room);
    return { ok: true, code, hostToken: room.hostToken, state: room.hostView() };
  });

  on(socket, 'host:resume', ({ code, hostToken }) => {
    const room = isCode(code) ? rooms.get(code.toUpperCase()) : null;
    if (!room || !room.isHost(hostToken)) return { ok: false, error: 'Sala no encontrada.' };
    attachHost(socket, room);
    return { ok: true, state: room.hostView() };
  });

  on(socket, 'host:settings', asHost((room, p) => {
    room.updateSettings(isObj(p.settings) ? p.settings : {});
    sync(room);
    return { ok: true, state: room.hostView() };
  }));

  on(socket, 'host:newGame', asHost((room, { cardMode }) => {
    room.newGame({ cardMode });
    emitPlayers(room, 'game', { event: 'new' });
    sync(room);
    return { ok: true, state: room.hostView() };
  }));

  on(socket, 'host:start', asHost((room) => {
    room.start();
    emitPlayers(room, 'game', { event: 'start' });
    sync(room);
    return { ok: true, state: room.hostView() };
  }));

  on(socket, 'host:draw', asHost((room) => {
    const res = room.draw();
    if (res.error) return { ok: false, error: res.error };
    sync(room);
    return { ok: true, number: res.number, index: res.index };
  }));

  on(socket, 'host:reveal', asHost((room, { number, phrase }) => ({ ok: room.reveal(number, phrase ?? null) })));

  on(socket, 'host:pause', asHost((room) => { room.pause(); sync(room); return { ok: true }; }));
  on(socket, 'host:resume-game', asHost((room) => { room.resume(); sync(room); return { ok: true }; }));

  on(socket, 'host:continue', asHost((room) => {
    const ok = room.continue();
    emitPlayers(room, 'game', { event: 'continue' });
    sync(room);
    return { ok };
  }));

  on(socket, 'host:grant', asHost((room, { kind, label }) => {
    if (kind !== 'line' && kind !== 'bingo') return { ok: false, error: 'Premio no válido.' };
    return { ok: room.grantPhysical(kind, typeof label === 'string' ? label : '') };
  }));

  on(socket, 'host:kick', asHost((room, { playerId }) => {
    const p = typeof playerId === 'string' ? room.kick(playerId) : null;
    if (!p) return { ok: false, error: 'Jugador no encontrado.' };
    io.to(`player:${p.id}`).emit('kicked', { id: room.next() });
    io.in(`player:${p.id}`).socketsLeave([`players:${room.code}`, `player:${p.id}`]);
    sync(room);
    return { ok: true };
  }));

  /* Players */
  on(socket, 'room:info', ({ code }) => {
    const room = isCode(code) ? rooms.get(code.toUpperCase()) : null;
    return room ? { ok: true, ...room.lobbyInfo() } : { ok: false, error: 'No existe ninguna sala con ese código.' };
  });

  on(socket, 'player:join', ({ code, name, avatar, cards }) => {
    const room = isCode(code) ? rooms.get(code.toUpperCase()) : null;
    if (!room) return { ok: false, error: 'No existe ninguna sala con ese código.' };
    const { player, error } = room.join({ name, avatar, cards });
    if (error) return { ok: false, error };
    attachPlayer(socket, room, player);
    emitHost(room, 'player:joined', room.playerSummary(player));
    sync(room);
    return { ok: true, token: player.token, playerId: player.id, state: room.playerView(player) };
  });

  on(socket, 'player:resume', ({ code, token }) => {
    const room = isCode(code) ? rooms.get(code.toUpperCase()) : null;
    const player = room && typeof token === 'string' ? room.findByToken(token) : null;
    if (!player) return { ok: false, error: 'Tu sesión ya no existe.' };
    const wasOffline = !player.connected;
    attachPlayer(socket, room, player);
    if (wasOffline) emitHost(room, 'player:status', { playerId: player.id, connected: true });
    sync(room);
    return { ok: true, playerId: player.id, state: room.playerView(player) };
  });

  on(socket, 'player:mark', asPlayer((room, player, { cardId, number, marked }) => {
    if (typeof cardId !== 'string') return { ok: false, error: 'Cartón no válido.' };
    const res = room.mark(player, { cardId, number, marked: !!marked });
    return res.error ? { ok: false, error: res.error } : res;
  }));

  on(socket, 'player:claim', asPlayer((room, player, { kind }) => {
    const res = room.claim(player, kind);
    return res.error ? { ok: false, error: res.error } : res;
  }));

  socket.on('disconnect', () => {
    const { role, room, player } = socket.data;
    if (role !== 'player' || !player) return;
    player.sockets.delete(socket.id);
    if (!player.sockets.size && room.players.has(player.id)) {
      player.connected = false;
      player.lastSeen = Date.now();
      emitHost(room, 'player:status', { playerId: player.id, connected: false });
      sync(room);
    }
  });
});

/* ---------- Start ---------- */

httpServer.listen(PORT, '0.0.0.0', () => {
  const lan = lanAddresses();
  const published = publicOrigin({ protocol: 'http', get: () => 'localhost' });
  const c = (code, s) => (process.stdout.isTTY ? `\x1b[${code}m${s}\x1b[0m` : s);
  console.log(`\n  ${c('1;33', 'BELINGO 90')} ${c('2', PROD ? '· producción' : TEST ? '· pruebas' : '· desarrollo')}\n`);
  if (published) {
    console.log(`  ${c('32', '➜')}  Internet:          ${c('36', published)}`);
    console.log(`  ${c('2', '    El QR usa esta dirección pública cuando la configuración es desde ese dominio.')}`);
    return;
  }
  console.log(`  ${c('32', '➜')}  En este ordenador:  ${c('36', `http://localhost:${PORT}/host`)}`);
  if (lan.length) {
    lan.forEach((a, i) => console.log(`  ${c('32', '➜')}  ${i ? '                    ' : 'En la red local:   '} ${c('36', `http://${a.address}:${PORT}/`)}  ${c('2', `(${a.name})`)}`));
    console.log(`\n  Los móviles se unen escaneando el código QR de la pantalla del anfitrión`);
    console.log(`  o abriendo ${c('36', `http://${lan[0].address}:${PORT}/play`)}\n`);
  } else {
    console.log(`\n  ${c('33', 'No se ha detectado ninguna red local: conecta el ordenador a la wifi para jugar con móviles.')}\n`);
  }
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    for (const room of rooms.values()) store.saveRoom(room);
    process.exit(0);
  });
}
