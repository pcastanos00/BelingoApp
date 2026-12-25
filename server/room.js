import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { BingoEngine, PHASES } from '../src/core/BingoEngine.js';
import { generateCard } from '../src/core/CardGenerator.js';
import { AVATAR_IDS } from '../src/shared/avatars.js';

export const MARKING = ['manual', 'assisted', 'auto'];
export const CARD_MODES = ['physical', 'digital', 'both'];
const CLAIM_COOLDOWN_MS = 8000;
const REVEAL_TIMEOUT_MS = 9000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function makeRoomCode() {
  const bytes = randomBytes(6);
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

function cleanName(name) {
  if (typeof name !== 'string') return null;
  const v = name.replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 18);
  return v.length ? v : null;
}

function rowsOf(card) {
  return card.grid.map((row) => row.filter((n) => n != null));
}

export class Room {
  constructor({ code, hostToken, data, players = [] }, hooks) {
    this.code = code;
    this.hostToken = hostToken;
    this.hooks = hooks;
    this.settings = {
      cardMode: 'digital',
      maxPlayers: 30,
      locked: false,
      cardsPerPlayer: 3,
      marking: 'manual',
      tieWindowMs: 5000,
      ...(data?.settings || {}),
    };
    this.status = data?.status || 'lobby';
    this.engine = new BingoEngine(data?.engine || null);
    if (!this.engine.hasGame) this.engine.state.gameNumber = data?.engine?.gameNumber || 0;
    // The engine resumes interrupted extractions as shown, so every stored ball counts as revealed.
    this.revealed = this.engine.drawn.length;
    this.phrases = data?.phrases || {};
    this.hold = data?.hold || null;
    this.prizes = data?.prizes || Room.freshPrizes();
    this.seq = data?.seq || 0;
    this.deal = data?.deal || 0;
    this.signatures = new Set();
    this.players = new Map();
    for (const p of players) {
      const player = { ...p, connected: false, sockets: new Set(), marks: p.marks || {}, recent: new Map() };
      this.players.set(p.id, player);
      player.cards.forEach((c) => this.signatures.add(c.numbers.join(',')));
    }
    // Tie windows and in-flight reveals cannot survive a restart: settle them now.
    for (const kind of ['line', 'bingo']) if (this.prizes[kind].status === 'window') this.closePrize(kind);
    this.hostRecent = new Map();
  }

  static freshPrizes() {
    return { line: { status: 'open', winners: [] }, bingo: { status: 'open', winners: [] } };
  }

  toJSON() {
    const prizes = {};
    for (const k of ['line', 'bingo']) prizes[k] = { status: this.prizes[k].status, ball: this.prizes[k].ball, winners: this.prizes[k].winners };
    return {
      settings: this.settings, status: this.status, engine: this.engine.serialize(), revealed: this.revealed,
      phrases: this.phrases, hold: this.hold, prizes, seq: this.seq, deal: this.deal,
    };
  }

  isHost(token) { return safeEqual(token, this.hostToken); }

  next() { this.seq += 1; return this.seq; }

  /* ---------- Views (the only data that ever leaves the server) ---------- */

  revealedBalls() { return this.engine.drawn.slice(0, this.revealed); }

  publicPrize(kind, { forHost = false } = {}) {
    const p = this.prizes[kind];
    return {
      status: p.status,
      winners: p.winners.map((w) => ({
        playerId: w.playerId || null, name: w.name, avatar: w.avatar, physical: !!w.physical,
        ...(forHost ? { cardId: w.cardId, grid: w.grid, row: w.row } : {}),
      })),
    };
  }

  playerSummary(p) {
    return { id: p.id, name: p.name, avatar: p.avatar, connected: p.connected, cards: p.cards.length, joinedAt: p.joinedAt };
  }

  hostView() {
    const s = this.engine.state;
    return {
      seq: this.seq,
      code: this.code,
      status: this.status,
      settings: this.settings,
      game: {
        phase: s.phase, drawn: [...s.drawn], gameNumber: s.gameNumber, lineGranted: s.lineGranted, bingoGranted: s.bingoGranted,
        startedAt: s.startedAt, finishedAt: s.finishedAt, revealed: this.revealed,
      },
      hold: this.hold,
      prizes: { line: this.publicPrize('line', { forHost: true }), bingo: this.publicPrize('bingo', { forHost: true }) },
      players: [...this.players.values()].map((p) => this.playerSummary(p)),
    };
  }

  playerView(p) {
    const s = this.engine.state;
    const drawn = this.revealedBalls();
    return {
      seq: this.seq,
      code: this.code,
      status: this.status,
      settings: { marking: this.settings.marking, cardsPerPlayer: this.settings.cardsPerPlayer, cardMode: this.settings.cardMode },
      game: { phase: s.phase === PHASES.EXTRAYENDO ? PHASES.MOSTRANDO : s.phase, drawn, gameNumber: s.gameNumber, lastPhrase: this.phrases[drawn.length] || null },
      hold: this.hold ? this.hold.reason : null,
      prizes: { line: this.publicPrize('line'), bingo: this.publicPrize('bingo') },
      playersCount: this.players.size,
      me: { id: p.id, name: p.name, avatar: p.avatar, cards: p.cards, marks: p.marks, cooldownUntil: p.cooldownUntil || 0 },
    };
  }

  lobbyInfo() {
    return {
      code: this.code, status: this.status, locked: this.settings.locked, full: this.players.size >= this.settings.maxPlayers,
      cardsPerPlayer: this.settings.cardsPerPlayer, gameNumber: this.engine.state.gameNumber,
    };
  }

  /* ---------- Players ---------- */

  dealCards(player, count) {
    player.cards = [];
    for (let i = 0; i < count; i++) {
      let card;
      do { card = generateCard(); } while (this.signatures.has(card.numbers.join(',')) || this.cardIdTaken(card.id));
      this.signatures.add(card.numbers.join(','));
      player.cards.push({ id: card.id, grid: card.grid, numbers: card.numbers });
    }
    player.marks = Object.fromEntries(player.cards.map((c) => [c.id, []]));
    player.deal = this.deal;
    this.hooks.saveCards(this, player, this.deal);
  }

  cardIdTaken(id) {
    for (const p of this.players.values()) if (p.cards.some((c) => c.id === id)) return true;
    return false;
  }

  join({ name, avatar, cards }) {
    const clean = cleanName(name);
    if (!clean) return { error: 'Escribe un nombre o apodo.' };
    if (!AVATAR_IDS.includes(avatar)) return { error: 'Elige un avatar.' };
    if (this.settings.locked) return { error: 'La sala está cerrada a nuevos jugadores.' };
    if (this.players.size >= this.settings.maxPlayers) return { error: 'La sala está completa.' };
    if (this.status === 'finished') return { error: 'La partida ha terminado. Espera a la siguiente.' };
    const count = Number.isInteger(cards) ? Math.min(Math.max(cards, 1), this.settings.cardsPerPlayer) : 1;
    const player = {
      id: randomUUID(), token: randomBytes(24).toString('base64url'), name: clean, avatar,
      joinedAt: Date.now(), connected: false, sockets: new Set(), marks: {}, cooldownUntil: 0, recent: new Map(), cards: [],
    };
    this.dealCards(player, count);
    this.players.set(player.id, player);
    this.hooks.savePlayer(this, player);
    this.touch();
    return { player };
  }

  findByToken(token) {
    for (const p of this.players.values()) if (safeEqual(token, p.token)) return p;
    return null;
  }

  kick(playerId) {
    const p = this.players.get(playerId);
    if (!p) return null;
    this.players.delete(playerId);
    p.cards.forEach((c) => this.signatures.delete(c.numbers.join(',')));
    this.hooks.deletePlayer(playerId);
    this.touch();
    return p;
  }

  /* ---------- Host settings & lifecycle ---------- */

  updateSettings(patch) {
    const s = this.settings;
    if ('locked' in patch) s.locked = !!patch.locked;
    if (Number.isInteger(patch.maxPlayers)) s.maxPlayers = Math.min(Math.max(patch.maxPlayers, 1), 200);
    if (Number.isInteger(patch.cardsPerPlayer)) s.cardsPerPlayer = Math.min(Math.max(patch.cardsPerPlayer, 1), 6);
    if (MARKING.includes(patch.marking)) {
      const switchedToAuto = patch.marking === 'auto' && s.marking !== 'auto';
      s.marking = patch.marking;
      if (switchedToAuto) this.autoMarkAll();
    }
    if (CARD_MODES.includes(patch.cardMode)) s.cardMode = patch.cardMode;
    if (Number.isInteger(patch.tieWindowMs)) s.tieWindowMs = Math.min(Math.max(patch.tieWindowMs, 0), 15000);
    this.touch();
  }

  /** Prepares a new game. Digital games wait in the lobby; physical games start straight away. */
  newGame({ cardMode } = {}) {
    if (CARD_MODES.includes(cardMode)) this.settings.cardMode = cardMode;
    clearTimeout(this.revealTimer);
    for (const k of ['line', 'bingo']) clearTimeout(this.prizes[k]?.timer);
    this.prizes = Room.freshPrizes();
    this.hold = null;
    this.phrases = {};
    this.revealed = 0;
    const nextNumber = (this.engine.state.gameNumber || 0) + 1;
    this.engine = new BingoEngine();
    this.engine.state.gameNumber = nextNumber - 1;
    this.deal += 1;
    this.signatures = new Set();
    for (const p of this.players.values()) {
      this.dealCards(p, Math.min(Math.max(p.cards.length, 1), this.settings.cardsPerPlayer));
      p.cooldownUntil = 0;
      this.hooks.savePlayer(this, p);
    }
    this.status = 'lobby';
    if (this.settings.cardMode === 'physical') this.start();
    this.touch();
  }

  start() {
    if (this.status === 'playing') return;
    const gameNumber = (this.engine.state.gameNumber || 0) + 1;
    this.engine.start(gameNumber);
    this.revealed = 0;
    this.status = 'playing';
    this.hooks.saveGame(this);
    this.touch();
  }

  /* ---------- Drawing ---------- */

  draw() {
    if (this.status !== 'playing') return { error: 'La partida no ha empezado.' };
    if (this.hold) return { error: 'La partida está detenida mientras se comprueba un premio.' };
    if (this.engine.phase === PHASES.PAUSADO) this.engine.resume();
    const number = this.engine.beginDraw();
    if (number == null) return { error: 'No se puede extraer ahora.' };
    clearTimeout(this.revealTimer);
    // If the TV never confirms the animation, publish the ball anyway.
    this.revealTimer = setTimeout(() => this.reveal(number, null), REVEAL_TIMEOUT_MS);
    this.touch();
    return { number, index: this.engine.drawn.length };
  }

  /** Publishes the current ball to players once the TV has shown it. */
  reveal(number, phrase) {
    if (this.engine.phase !== PHASES.EXTRAYENDO || this.engine.last !== number) return false;
    clearTimeout(this.revealTimer);
    this.engine.finishDraw();
    this.revealed = this.engine.drawn.length;
    if (typeof phrase === 'string' && phrase.length <= 80) this.phrases[this.revealed] = phrase;
    if (this.settings.marking === 'auto') {
      for (const p of this.players.values()) {
        let changed = false;
        for (const c of p.cards) {
          if (c.numbers.includes(number) && !p.marks[c.id].includes(number)) { p.marks[c.id].push(number); changed = true; }
        }
        if (changed) this.hooks.savePlayer(this, p);
      }
    }
    if (this.engine.isFinished) this.status = 'finished';
    this.hooks.saveGame(this);
    this.touch();
    this.hooks.onReveal(this, { number, index: this.revealed, phrase: this.phrases[this.revealed] || null });
    return true;
  }

  pause() { const ok = this.engine.pause(); this.touch(); return ok; }
  resume() { const ok = this.engine.resume(); this.touch(); return ok; }

  /* ---------- Marks ---------- */

  /** Marks every ball already shown on every card (used when automatic marking is turned on mid-game). */
  autoMarkAll() {
    const drawn = new Set(this.revealedBalls());
    for (const p of this.players.values()) {
      for (const c of p.cards) p.marks[c.id] = c.numbers.filter((n) => drawn.has(n) || (p.marks[c.id] || []).includes(n));
      this.hooks.savePlayer(this, p);
    }
  }

  mark(player, { cardId, number, marked }) {
    const card = player.cards.find((c) => c.id === cardId);
    if (!card || !Number.isInteger(number) || !card.numbers.includes(number)) return { error: 'Número no válido.' };
    if (this.status !== 'playing') return { error: 'La partida no está en juego.' };
    const set = new Set(player.marks[cardId] || []);
    if (marked) {
      if (this.settings.marking === 'assisted' && !this.revealedBalls().includes(number)) return { ok: false, reason: 'not-drawn' };
      set.add(number);
    } else {
      set.delete(number);
    }
    player.marks[cardId] = [...set];
    this.hooks.savePlayer(this, player);
    return { ok: true, marks: player.marks[cardId] };
  }

  /* ---------- Claims ---------- */

  evaluate(player, kind, upTo = this.revealed) {
    const drawn = new Set(this.revealedBalls().slice(0, upTo));
    const needsMarks = this.settings.marking !== 'auto';
    let best = null;
    for (const card of player.cards) {
      const marks = new Set(player.marks[card.id] || []);
      const groups = kind === 'line' ? rowsOf(card).map((nums, row) => ({ nums, row })) : [{ nums: card.numbers, row: null }];
      for (const { nums, row } of groups) {
        const missing = nums.filter((n) => !drawn.has(n));
        const unmarked = needsMarks ? nums.filter((n) => drawn.has(n) && !marks.has(n)) : [];
        const score = missing.length * 10 + unmarked.length;
        if (!best || score < best.score) best = { score, card, row, missing, unmarked };
      }
    }
    return { valid: !!best && best.score === 0, ...best };
  }

  claim(player, kind) {
    if (kind !== 'line' && kind !== 'bingo') return { error: 'Premio no válido.' };
    if (this.status !== 'playing') return { ok: false, reason: 'not-playing', message: 'La partida no está en juego.' };
    const prize = this.prizes[kind];
    if (prize.status === 'closed') return { ok: false, reason: 'closed', message: kind === 'line' ? 'La línea ya se ha cantado.' : 'El bingo ya se ha cantado.' };
    if (kind === 'line' && this.prizes.bingo.status !== 'open') return { ok: false, reason: 'closed', message: 'Ya se está comprobando un bingo.' };
    const now = Date.now();
    if (player.cooldownUntil > now) return { ok: false, reason: 'cooldown', until: player.cooldownUntil, message: 'Espera un momento antes de volver a cantar.' };
    if (prize.winners.some((w) => w.playerId === player.id)) return { ok: true, pending: true };

    // During a tie window only the ball that triggered the prize counts.
    const result = this.evaluate(player, kind, prize.status === 'window' ? prize.ball : this.revealed);
    // Any claim stops the draw immediately.
    if (this.engine.phase === PHASES.MOSTRANDO || this.engine.phase === PHASES.PREPARADO) this.engine.pause();
    const claimAt = now;

    if (result.valid) {
      prize.winners.push({
        playerId: player.id, name: player.name, avatar: player.avatar, cardId: result.card.id, grid: result.card.grid,
        row: result.row, ball: this.revealed, at: claimAt,
      });
      if (prize.status === 'open') {
        prize.status = 'window';
        prize.ball = this.revealed;
        this.hold = { reason: 'prize', kind };
        prize.timer = setTimeout(() => this.closePrize(kind), this.settings.tieWindowMs);
      }
      this.touch();
      this.hooks.onClaim(this, { player, kind, valid: true, at: claimAt });
      return { ok: true, pending: true };
    }

    player.cooldownUntil = now + CLAIM_COOLDOWN_MS;
    this.hooks.savePlayer(this, player);
    if (!this.hold) this.hold = { reason: 'invalid', kind, name: player.name };
    this.touch();
    this.hooks.onClaim(this, { player, kind, valid: false, at: claimAt });
    return {
      ok: false, reason: 'invalid', cardId: result.card?.id, row: result.row, missing: result.missing || [], unmarked: result.unmarked || [],
      until: player.cooldownUntil,
    };
  }

  closePrize(kind) {
    const prize = this.prizes[kind];
    clearTimeout(prize.timer);
    if (prize.status === 'closed') return;
    prize.status = 'closed';
    if (kind === 'line') {
      this.engine.state.lineGranted = true;
      this.hold = { reason: 'celebration', kind };
    } else {
      this.engine.grantBingo();
      this.status = 'finished';
      this.hold = null;
      if (this.prizes.line.status !== 'closed') { clearTimeout(this.prizes.line.timer); this.prizes.line.status = 'closed'; }
    }
    this.hooks.saveGame(this);
    this.touch();
    this.hooks.onPrize?.(this, kind);
  }

  /** Organizer grants a prize to a physical card validated at the table. */
  grantPhysical(kind, label) {
    const prize = this.prizes[kind];
    if (prize.status === 'closed') return false;
    prize.winners.push({ name: cleanName(label) || 'Cartón físico', avatar: null, physical: true, ball: this.revealed, at: Date.now() });
    if (prize.status === 'open') prize.status = 'window';
    this.closePrize(kind);
    return true;
  }

  continue() {
    if (this.hold && (this.prizes.line.status === 'window' || this.prizes.bingo.status === 'window')) return false;
    this.hold = null;
    if (this.engine.phase === PHASES.LINEA || this.engine.phase === PHASES.BINGO) this.engine.cancelCheck();
    this.touch();
    return true;
  }

  prizeSummary() {
    return { line: this.prizes.line.winners.map((w) => w.name), bingo: this.prizes.bingo.winners.map((w) => w.name) };
  }

  touch() { this.hooks.persist(this); }
}
