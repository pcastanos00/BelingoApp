import { BingoEngine, PHASES } from './BingoEngine.js';

/**
 * Host-side mirror of the server game. Exposes the same API as BingoEngine so the TV
 * interface works identically, but every decision (next ball, prizes) is made by the server.
 */
export class RemoteGame extends BingoEngine {
  constructor(conn) {
    super();
    this.conn = conn;
    this.room = null;
    this.remote = true;
  }

  apply(view) {
    this.room = view;
    const g = view.game;
    const inFlight = this.state.phase === PHASES.EXTRAYENDO && g.drawn.length === this.state.drawn.length;
    this.state = {
      ...this.state,
      phase: inFlight ? PHASES.EXTRAYENDO : g.phase,
      drawn: [...g.drawn],
      gameNumber: g.gameNumber,
      lineGranted: g.lineGranted,
      bingoGranted: g.bingoGranted,
      startedAt: g.startedAt,
      finishedAt: g.finishedAt,
      order: [],
    };
  }

  get status() { return this.room?.status || 'lobby'; }
  get hasGame() { return this.status === 'playing' || this.status === 'finished'; }
  get isFinished() { return this.status === 'finished' || this.state.phase === PHASES.FINALIZADO; }
  get onHold() { return !!this.room?.hold; }

  canDraw() {
    return this.status === 'playing' && !this.onHold && this.remaining > 0
      && (this.state.phase === PHASES.PREPARADO || this.state.phase === PHASES.MOSTRANDO);
  }

  async beginDraw() {
    if (!this.canDraw()) return null;
    this.state.phase = PHASES.EXTRAYENDO;
    const res = await this.conn.call('host:draw');
    if (!res.ok) {
      this.state.phase = PHASES.MOSTRANDO;
      this.lastError = res.error;
      return null;
    }
    if (!this.state.drawn.includes(res.number)) this.state.drawn.push(res.number);
    return res.number;
  }

  finishDraw(phrase = null) {
    if (this.state.phase !== PHASES.EXTRAYENDO) return;
    this.state.phase = this.remaining === 0 ? PHASES.FINALIZADO : PHASES.MOSTRANDO;
    this.conn.call('host:reveal', { number: this.last, phrase });
  }

  pause() {
    if (![PHASES.PREPARADO, PHASES.MOSTRANDO].includes(this.state.phase)) return false;
    this.state.phase = PHASES.PAUSADO;
    this.conn.call('host:pause');
    return true;
  }

  resume() {
    if (this.state.phase !== PHASES.PAUSADO) return false;
    this.state.phase = PHASES.MOSTRANDO;
    this.conn.call('host:resume-game');
    return true;
  }

  grantLine(label) {
    this.state.lineGranted = true;
    return this.conn.call('host:grant', { kind: 'line', label });
  }

  grantBingo(label) {
    this.state.bingoGranted = true;
    return this.conn.call('host:grant', { kind: 'bingo', label });
  }

  continue() { return this.conn.call('host:continue'); }

  serialize() { return null; }
}
