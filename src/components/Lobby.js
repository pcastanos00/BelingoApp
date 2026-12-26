import { gsap } from 'gsap';
import { avatarSvg } from '../shared/avatars.js';
import { icon } from '../utils/icons.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** TV waiting room: QR, room code, LAN address, live player roster and room settings. */
export class Lobby {
  constructor(root, conn, storage, { onStart, onBack }) {
    this.root = root;
    this.conn = conn;
    this.storage = storage;
    this.onStart = onStart;
    this.onBack = onBack;
    this.net = null;
    this.view = null;
    this.welcomeQueue = [];
    this.root.innerHTML = `
      <header class="lobby-top">
        <button class="btn btn-ghost" data-lobby="back">${icon('back')}<span>Inicio</span></button>
        <div class="lobby-brand">BELINGO<span>90</span></div>
        <button class="icon-btn lobby-settings-toggle" data-lobby="settings" aria-label="Ajustes" title="Ajustes" aria-expanded="false">${icon('settings')}</button>
      </header>
      <section class="lobby-join">
        <h1>Escanea para entrar</h1>
        <div class="qr-card"><div class="qr" id="lobby-qr" role="img" aria-label="Código QR para unirse"></div></div>
        
        <p class="room-code" id="lobby-code"></p>
        <p class="join-url" id="lobby-url"></p>
        <label class="ip-pick" id="ip-pick" hidden><span>Red</span><select id="lobby-ip"></select></label>
        <p class="join-help">Abre el enlace desde cualquier móvil.</p>
      </section>
      <section class="lobby-players">
        <header><h2>Jugadores</h2><span class="player-count" id="lobby-count"></span></header>
        <ul class="roster" id="lobby-roster"></ul>
        <p class="roster-empty" id="lobby-empty">Sin jugadores aún.</p>
        <div class="lobby-settings" hidden>
          <div class="ls-row"><span>Cartones por persona</span><div class="segmented small" data-setting="cardsPerPlayer">${[1, 2, 3, 4, 5, 6].map((n) => `<label><input type="radio" name="ls-cards" value="${n}"><span>${n}</span></label>`).join('')}</div></div>
          <div class="ls-row"><span>Marcado</span><div class="segmented small" data-setting="marking">
            <label><input type="radio" name="ls-marking" value="manual"><span>Manual</span></label>
            <label><input type="radio" name="ls-marking" value="assisted"><span>Asistido</span></label>
            <label><input type="radio" name="ls-marking" value="auto"><span>Automático</span></label></div></div>
          <div class="ls-row"><span>Empates</span><div class="segmented small" data-setting="tieWindowMs">
            ${[0, 3000, 5000, 10000].map((ms) => `<label><input type="radio" name="ls-tie" value="${ms}"><span>${ms ? `${ms / 1000} s` : 'No'}</span></label>`).join('')}</div></div>
          <div class="ls-row"><span>Máximo de jugadores</span><div class="stepper">
            <button class="icon-btn" data-step="-1" aria-label="Menos jugadores">−</button><output id="lobby-max"></output><button class="icon-btn" data-step="1" aria-label="Más jugadores">+</button></div></div>
          <label class="ls-row switch"><span>Cerrar la sala a nuevos jugadores</span><input type="checkbox" id="lobby-lock" role="switch"></label>
        </div>
        <button class="btn btn-gold btn-xl lobby-start" data-lobby="start">${icon('play', 22)}<span>Comenzar partida</span></button>
      </section>
      <div class="welcome-banner" id="welcome-banner" aria-live="polite" hidden></div>`;
    this.bind();
  }

  bind() {
    this.root.addEventListener('click', (e) => {
      const act = e.target.closest('[data-lobby]')?.dataset.lobby;
      if (act === 'back') this.onBack();
      if (act === 'start') this.onStart();
      if (act === 'settings') {
        const settings = this.root.querySelector('.lobby-settings');
        settings.hidden = !settings.hidden;
        const toggle = this.root.querySelector('[data-lobby="settings"]');
        toggle.setAttribute('aria-expanded', String(!settings.hidden));
        toggle.ariaLabel = settings.hidden ? 'Ajustes' : 'Cerrar ajustes';
        toggle.title = settings.hidden ? 'Ajustes' : 'Cerrar ajustes';
      }
      const step = e.target.closest('[data-step]');
      if (step && this.view) this.setSetting({ maxPlayers: this.view.settings.maxPlayers + Number(step.dataset.step) * (this.view.settings.maxPlayers >= 20 ? 5 : 1) });
      const kick = e.target.closest('[data-kick]');
      if (kick) this.kick(kick);
    });
    this.root.addEventListener('change', (e) => {
      const group = e.target.closest('[data-setting]');
      if (group) {
        const key = group.dataset.setting;
        const value = key === 'marking' ? e.target.value : Number(e.target.value);
        this.setSetting({ [key]: value });
      }
      if (e.target.id === 'lobby-lock') this.setSetting({ locked: e.target.checked });
      if (e.target.id === 'lobby-ip') { this.storage.write('host:ip', e.target.value); this.renderJoin(); }
    });
  }

  async setSetting(patch) {
    const res = await this.conn.call('host:settings', { settings: patch });
    if (res.state) this.update(res.state);
  }

  async kick(btn) {
    if (btn.dataset.armed !== '1') {
      btn.dataset.armed = '1';
      btn.classList.add('armed');
      btn.setAttribute('aria-label', `Confirmar expulsión de ${btn.dataset.name}`);
      setTimeout(() => { btn.dataset.armed = ''; btn.classList.remove('armed'); }, 3000);
      return;
    }
    const li = btn.closest('li');
    await gsap.to(li, { scale: 0.6, opacity: 0, duration: 0.3, ease: 'power2.in' });
    await this.conn.call('host:kick', { playerId: btn.dataset.kick });
  }

  async show(view) {
    if (!this.net) this.net = await this.conn.network();
    const settings = this.root.querySelector('.lobby-settings');
    settings.hidden = true;
    const toggle = this.root.querySelector('[data-lobby="settings"]');
    toggle.setAttribute('aria-expanded', String(!settings.hidden));
    toggle.ariaLabel = 'Ajustes';
    toggle.title = 'Ajustes';
    this.update(view, { intro: true });
    this.renderJoin();
  }

  joinUrl() {
    const code = this.view?.code;
    if (this.net?.publicOrigin) return `${this.net.publicOrigin}/join/${code}`;
    const addrs = this.net?.addresses || [];
    const saved = this.storage.read('host:ip', null);
    const ip = addrs.find((a) => a.address === saved)?.address || addrs[0]?.address;
    const port = this.net?.port || location.port;
    if (ip) return `http://${ip}:${port}/join/${code}`;
    const h = location.hostname;
    // Never offer localhost in the QR: phones cannot reach it.
    if (h && h !== 'localhost' && h !== '127.0.0.1' && h !== '::1') return `${location.protocol}//${location.host}/join/${code}`;
    return null;
  }

  renderJoin() {
    if (!this.view) return;
    const url = this.joinUrl();
    const addrs = this.net?.addresses || [];
    const pick = this.root.querySelector('#ip-pick');
    pick.hidden = addrs.length < 2;
    const sel = this.root.querySelector('#lobby-ip');
    sel.innerHTML = addrs.map((a) => `<option value="${a.address}">${a.address} · ${esc(a.name)}</option>`).join('');
    if (url) sel.value = new URL(url).hostname;
    this.root.querySelector('#lobby-code').textContent = this.view.code;
    const urlEl = this.root.querySelector('#lobby-url');
    const qr = this.root.querySelector('#lobby-qr');
    if (!url) {
      urlEl.textContent = 'No se detecta ninguna red local. Conecta el ordenador a la wifi.';
      qr.innerHTML = '';
      return;
    }
    urlEl.textContent = url.replace(/^https?:\/\//, '');
    this.root.dataset.joinUrl = url;
    if (qr.dataset.url !== url) {
      qr.dataset.url = url;
      fetch(`/api/qr?text=${encodeURIComponent(url)}`).then((r) => r.text()).then((svg) => { qr.innerHTML = svg; });
    }
  }

  update(view, { intro = false } = {}) {
    const first = !this.view || this.view.code !== view.code;
    this.view = view;
    const s = view.settings;
    this.root.querySelector('#lobby-count').textContent = `${view.players.length} / ${s.maxPlayers}`;
    this.root.querySelector('#lobby-max').textContent = s.maxPlayers;
    this.root.querySelector('#lobby-lock').checked = s.locked;
    for (const [key, val] of [['cardsPerPlayer', s.cardsPerPlayer], ['marking', s.marking], ['tieWindowMs', s.tieWindowMs]]) {
      this.root.querySelectorAll(`[data-setting="${key}"] input`).forEach((i) => { i.checked = String(val) === i.value; });
    }
    const start = this.root.querySelector('[data-lobby="start"]');
    start.disabled = s.cardMode === 'digital' && view.players.length === 0;
    start.querySelector('span').textContent = view.players.length ? `Comenzar partida · ${view.players.length} ${view.players.length === 1 ? 'jugador' : 'jugadores'}` : 'Comenzar partida';

    const roster = this.root.querySelector('#lobby-roster');
    const existing = new Map([...roster.children].map((li) => [li.dataset.id, li]));
    const added = [];
    for (const p of view.players) {
      let li = existing.get(p.id);
      if (!li) {
        li = document.createElement('li');
        li.dataset.id = p.id;
        li.innerHTML = `<span class="r-avatar">${avatarSvg(p.avatar)}</span><span class="r-name"></span><span class="r-meta"></span>
          <button class="r-kick" data-kick="${p.id}" data-name="${esc(p.name)}" aria-label="Expulsar a ${esc(p.name)}" title="Expulsar">${icon('close', 16)}</button>`;
        roster.appendChild(li);
        added.push(li);
      }
      existing.delete(p.id);
      li.querySelector('.r-name').textContent = p.name;
      li.querySelector('.r-meta').innerHTML = `<i class="${p.connected ? 'on' : 'off'}"></i>${p.cards} ${p.cards === 1 ? 'cartón' : 'cartones'}`;
      li.classList.toggle('offline', !p.connected);
    }
    existing.forEach((li) => li.remove());
    this.root.querySelector('#lobby-empty').hidden = view.players.length > 0;
    if (added.length && !intro && !first) {
      gsap.fromTo(added, { scale: 0.3, opacity: 0, y: 30 }, { scale: 1, opacity: 1, y: 0, duration: 0.6, ease: 'back.out(2)', stagger: 0.08 });
    } else if (added.length) {
      gsap.fromTo(added, { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.5, stagger: 0.04, ease: 'power3.out' });
    }
    if (first) this.renderJoin();
  }

  /** Big "¡Bienvenido, Pablo!" banner; queued so simultaneous arrivals are all shown. */
  welcome(player) {
    this.welcomeQueue.push(player);
    if (this.welcomeQueue.length === 1) this.nextWelcome();
  }

  nextWelcome() {
    const player = this.welcomeQueue[0];
    if (!player) return;
    const el = this.root.querySelector('#welcome-banner');
    el.innerHTML = `<span class="wb-avatar">${avatarSvg(player.avatar)}</span><span class="wb-text"><small>¡Bienvenido!</small><b>${esc(player.name)}</b></span>`;
    el.hidden = false;
    const tl = gsap.timeline({
      onComplete: () => { el.hidden = true; this.welcomeQueue.shift(); this.nextWelcome(); },
    });
    tl.fromTo(el, { y: 80, opacity: 0, scale: 0.8 }, { y: 0, opacity: 1, scale: 1, duration: 0.5, ease: 'back.out(2)' })
      .fromTo(el.querySelector('.wb-avatar'), { rotation: -40, scale: 0.3 }, { rotation: 0, scale: 1, duration: 0.6, ease: 'elastic.out(1, 0.5)' }, 0.1)
      .to(el, { y: -30, opacity: 0, duration: 0.35, ease: 'power2.in' }, this.welcomeQueue.length > 1 ? 1.1 : 1.9);
  }
}
