export const PHASES = Object.freeze({
  INICIO: 'inicio',
  PREPARADO: 'preparado',
  EXTRAYENDO: 'extrayendo',
  MOSTRANDO: 'mostrando',
  PAUSADO: 'pausado',
  LINEA: 'comprobando-linea',
  BINGO: 'comprobando-bingo',
  FINALIZADO: 'finalizado',
});

export function secureRandomInt(max) {
  if (max <= 1) return 0;
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  do { crypto.getRandomValues(buf); } while (buf[0] >= limit);
  return buf[0] % max;
}

export function secureShuffle(values) {
  const arr = [...values];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = secureRandomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function blankState() {
  return {
    phase: PHASES.INICIO,
    resumePhase: null,
    order: [],
    drawn: [],
    lineGranted: false,
    bingoGranted: false,
    startedAt: null,
    finishedAt: null,
    gameNumber: 0,
  };
}

export class BingoEngine {
  constructor(saved = null) {
    this.listeners = new Set();
    this.state = blankState();
    if (saved) this.restore(saved);
  }

  restore(saved) {
    const s = saved?.state ?? saved;
    const valid = s && Array.isArray(s.drawn) && Array.isArray(s.order) && s.order.length === 90
      && s.drawn.every((n, i) => s.order[i] === n);
    if (!valid) return false;
    this.state = { ...blankState(), ...structuredClone(s) };
    // An interrupted animation or open dialog resumes as a paused, readable state.
    if ([PHASES.EXTRAYENDO, PHASES.LINEA, PHASES.BINGO].includes(this.state.phase)) {
      this.state.phase = this.state.drawn.length ? PHASES.MOSTRANDO : PHASES.PREPARADO;
    }
    if (this.state.drawn.length === 90 && this.state.phase !== PHASES.FINALIZADO) this.state.phase = PHASES.FINALIZADO;
    return true;
  }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(type, payload) { this.listeners.forEach((fn) => fn(type, payload, this)); }

  get phase() { return this.state.phase; }
  get drawn() { return this.state.drawn; }
  get remaining() { return 90 - this.state.drawn.length; }
  get last() { return this.state.drawn.at(-1) ?? null; }
  /** Numbers still in the drum, in ascending order (never reveals the draw order). */
  get pending() {
    const drawn = new Set(this.state.drawn);
    return Array.from({ length: 90 }, (_, i) => i + 1).filter((n) => !drawn.has(n));
  }
  get hasGame() { return this.state.phase !== PHASES.INICIO && this.state.order.length === 90; }
  get isFinished() { return this.state.phase === PHASES.FINALIZADO; }

  start(gameNumber = (this.state.gameNumber || 0) + 1) {
    this.state = {
      ...blankState(),
      phase: PHASES.PREPARADO,
      order: secureShuffle(Array.from({ length: 90 }, (_, i) => i + 1)),
      startedAt: Date.now(),
      gameNumber,
    };
    this.emit('start');
  }

  canDraw() {
    return (this.state.phase === PHASES.PREPARADO || this.state.phase === PHASES.MOSTRANDO) && this.remaining > 0;
  }

  /** Commits the next ball and locks the engine until finishDraw() is called. */
  beginDraw() {
    if (!this.canDraw()) return null;
    const number = this.state.order[this.state.drawn.length];
    this.state.drawn.push(number);
    this.state.phase = PHASES.EXTRAYENDO;
    this.emit('draw', number);
    return number;
  }

  finishDraw() {
    if (this.state.phase !== PHASES.EXTRAYENDO) return;
    if (this.remaining === 0) {
      this.state.phase = PHASES.FINALIZADO;
      this.state.finishedAt = Date.now();
      this.emit('finished');
    } else {
      this.state.phase = PHASES.MOSTRANDO;
    }
    this.emit('shown', this.last);
  }

  pause() {
    if (![PHASES.PREPARADO, PHASES.MOSTRANDO].includes(this.state.phase)) return false;
    this.state.resumePhase = this.state.phase;
    this.state.phase = PHASES.PAUSADO;
    this.emit('pause');
    return true;
  }

  resume() {
    if (this.state.phase !== PHASES.PAUSADO) return false;
    this.state.phase = this.state.resumePhase || PHASES.MOSTRANDO;
    this.state.resumePhase = null;
    this.emit('resume');
    return true;
  }

  beginCheck(kind) {
    if (this.state.phase === PHASES.FINALIZADO && this.state.bingoGranted) return false;
    if (kind === 'line' && this.state.lineGranted) return false;
    if (this.state.phase === PHASES.EXTRAYENDO || !this.state.drawn.length) return false;
    if (this.state.phase !== PHASES.PAUSADO && this.state.phase !== PHASES.FINALIZADO) this.state.resumePhase = this.state.phase;
    else if (this.state.phase === PHASES.FINALIZADO) this.state.resumePhase = PHASES.FINALIZADO;
    this.state.phase = kind === 'line' ? PHASES.LINEA : PHASES.BINGO;
    return true;
  }

  cancelCheck() {
    if (![PHASES.LINEA, PHASES.BINGO].includes(this.state.phase)) return;
    this.state.phase = this.state.resumePhase || PHASES.MOSTRANDO;
    this.state.resumePhase = null;
  }

  grantLine() {
    this.state.lineGranted = true;
    this.cancelCheck();
    this.emit('line');
  }

  grantBingo() {
    this.state.bingoGranted = true;
    this.state.phase = PHASES.FINALIZADO;
    this.state.resumePhase = null;
    this.state.finishedAt = Date.now();
    this.emit('bingo');
  }

  /**
   * Validates a set of card numbers against the drawn balls.
   * @returns {{valid:boolean, missing:number[], duplicates:number[], invalid:number[]}}
   */
  validateNumbers(numbers, expected) {
    const invalid = numbers.filter((n) => !Number.isInteger(n) || n < 1 || n > 90);
    const seen = new Set();
    const duplicates = [];
    for (const n of numbers) { if (seen.has(n)) duplicates.push(n); seen.add(n); }
    const drawn = new Set(this.state.drawn);
    const missing = numbers.filter((n) => !invalid.includes(n) && !drawn.has(n));
    const complete = expected == null || numbers.length === expected;
    return { valid: complete && !invalid.length && !duplicates.length && !missing.length, missing, duplicates, invalid, complete };
  }

  /** Checks a stored card: bingo needs all 15 numbers, a line needs any full row. */
  validateCard(card, kind) {
    const drawn = new Set(this.state.drawn);
    if (kind === 'bingo') {
      const missing = card.numbers.filter((n) => !drawn.has(n));
      return { valid: missing.length === 0, missing };
    }
    const rows = card.grid.map((row) => row.filter((n) => n != null));
    const scored = rows.map((row, i) => ({ row: i + 1, missing: row.filter((n) => !drawn.has(n)) }));
    const winner = scored.find((r) => r.missing.length === 0);
    if (winner) return { valid: true, missing: [], row: winner.row };
    const best = scored.sort((a, b) => a.missing.length - b.missing.length)[0];
    return { valid: false, missing: best.missing, row: best.row };
  }

  serialize() { return structuredClone(this.state); }
}
