import { io } from 'socket.io-client';

/** Host-side link to the local game server. Falls back gracefully when the app runs without it. */
export class HostConnection {
  constructor(storage) {
    this.storage = storage;
    this.socket = null;
    this.available = false;
    this.listeners = new Map();
    this.session = storage.read('host:session', null);
  }

  async probe() {
    if (new URLSearchParams(location.search).has('offline')) return false;
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 1500);
      const res = await fetch('/api/health', { signal: ctrl.signal, cache: 'no-store' });
      clearTimeout(t);
      this.available = res.ok && (await res.json()).multiplayer === true;
    } catch {
      this.available = false;
    }
    return this.available;
  }

  connect() {
    this.socket = io({ transports: ['websocket', 'polling'], reconnectionDelay: 500, reconnectionDelayMax: 3000 });
    this.socket.on('connect', async () => {
      if (this.session) {
        const res = await this.call('host:resume', this.session);
        if (res.ok) this.emit('state', res.state);
        else { this.session = null; this.storage.remove('host:session'); }
      }
      this.emit('connection', true);
    });
    this.socket.on('disconnect', () => this.emit('connection', false));
    for (const ev of ['state', 'ball', 'claim', 'prize', 'player:joined', 'player:status']) {
      this.socket.on(ev, (data) => this.emit(ev, data));
    }
    return new Promise((resolve) => {
      if (this.socket.connected) resolve();
      else this.socket.once('connect', () => setTimeout(resolve, 0));
    });
  }

  get connected() { return !!this.socket?.connected; }
  get hasRoom() { return !!this.session; }

  on(ev, fn) {
    if (!this.listeners.has(ev)) this.listeners.set(ev, new Set());
    this.listeners.get(ev).add(fn);
  }

  emit(ev, data) { this.listeners.get(ev)?.forEach((fn) => fn(data)); }

  call(event, payload = {}) {
    const eid = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
    return new Promise((resolve) => {
      let done = false;
      const send = () => this.socket.timeout(6000).emit(event, { ...payload, eid }, (err, res) => {
        if (done) return;
        if (err) { if (this.socket.connected) send(); else this.socket.once('connect', send); return; }
        done = true;
        resolve(res || { ok: false });
      });
      send();
    });
  }

  async ensureRoom(cardMode) {
    if (this.session) return { ok: true };
    const res = await this.call('host:create', { cardMode });
    if (res.ok) {
      this.session = { code: res.code, hostToken: res.hostToken };
      this.storage.write('host:session', this.session);
      this.emit('state', res.state);
    }
    return res;
  }

  async network() {
    try { return await (await fetch('/api/network', { cache: 'no-store' })).json(); } catch { return { port: location.port, addresses: [] }; }
  }
}
