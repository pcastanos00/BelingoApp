import '@fontsource-variable/outfit';
import '@fontsource/sora/700.css';
import '@fontsource/sora/800.css';
import '../styles/variables.css';
import '../styles/balls.css';
import './play.css';
import { io } from 'socket.io-client';
import { gsap } from 'gsap';
import confetti from 'canvas-confetti';
import { AVATARS, avatarSvg } from '../shared/avatars.js';
import { ballColor, needsUnderline } from '../utils/colors.js';
import { captionText } from '../services/Announcer.js';

const SESSION_KEY = 'bingo-play:session';
const PREFS_KEY = 'bingo-play:prefs';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

const urlCode = (location.pathname.match(/^\/join\/([A-Za-z0-9]{6})/)?.[1] || new URLSearchParams(location.search).get('code') || '').toUpperCase();
let session = read(SESSION_KEY, null);
if (session && urlCode && session.code !== urlCode) session = null;
const prefs = { vibrate: true, ...read(PREFS_KEY, {}) };

let state = null;
let roomInfo = null;
let lastSeq = -1;
const seenEvents = new Set();
let claimPending = null;
let cardsKey = '';
let wakeLock = null;
const joinDraft = {
  name: read('bingo-play:name', ''),
  avatar: read('bingo-play:avatar', AVATARS[Math.floor(Math.random() * AVATARS.length)].id),
  cards: 1,
};

const root = document.querySelector('#play');
root.innerHTML = `
  <div class="conn-banner" id="conn-banner" role="status" hidden><span class="spinner"></span><span>Reconectando…</span></div>
  <main class="view" id="view"></main>
  <div class="sheet-backdrop" id="sheet" hidden><section class="sheet" role="dialog" aria-modal="true"></section></div>
  <div class="p-toast" id="p-toast" role="status" aria-live="polite" hidden></div>
  <div class="sr-only" id="p-live" aria-live="assertive"></div>`;
const view = document.querySelector('#view');
const $ = (s, el = document) => el.querySelector(s);

const socket = io({ transports: ['websocket', 'polling'], reconnectionDelay: 500, reconnectionDelayMax: 3000 });
const eid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
/** Emits with a request id; retries after a timeout so the server can deduplicate. */
const call = (event, payload = {}) => new Promise((resolve) => {
  const id = eid();
  let done = false;
  const send = () => socket.timeout(6000).emit(event, { ...payload, eid: id }, (err, res) => {
    if (done) return;
    if (err) { if (socket.connected) send(); else socket.once('connect', send); return; }
    done = true;
    resolve(res || { ok: false });
  });
  send();
});

function vibrate(pattern) { if (prefs.vibrate) navigator.vibrate?.(pattern); }
function announce(text) { const el = $('#p-live'); el.textContent = ''; requestAnimationFrame(() => { el.textContent = text; }); }
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }

let toastTimer;
function toast(text, ms = 3500) {
  const el = $('#p-toast');
  el.classList.toggle('over-game', view.classList.contains('v-game'));
  el.textContent = text;
  el.hidden = false;
  gsap.fromTo(el, { y: -16, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3, ease: 'power3.out' });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => gsap.to(el, { opacity: 0, y: -10, duration: 0.25, onComplete: () => { el.hidden = true; } }), ms);
}

function ballHtml(n, cls = '') {
  return `<span class="ball-css ${cls}" style="--ball-color:${ballColor(n)}"><span class="${needsUnderline(n) ? 'underline' : ''}">${n}</span></span>`;
}

/* ---------- Sheets ---------- */

function openSheet(html, { cls = '', onOpen } = {}) {
  const host = $('#sheet');
  const sheet = $('.sheet', host);
  sheet.className = `sheet ${cls}`;
  sheet.innerHTML = html;
  host.hidden = false;
  gsap.fromTo(sheet, { y: 60, opacity: 0 }, { y: 0, opacity: 1, duration: 0.35, ease: 'power3.out' });
  sheet.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeSheet));
  onOpen?.(sheet);
  sheet.querySelector('button')?.focus();
}
function closeSheet() { $('#sheet').hidden = true; }

/* ---------- Entry & join ---------- */

function brand(small = false) {
  return `<div class="brand ${small ? 'small' : ''}"><span>BELINGO</span><b>90</b></div>`;
}

function renderCodeEntry(error = '') {
  view.className = 'view v-entry';
  view.innerHTML = `
    ${brand()}
    <form class="entry" id="code-form">
      <h1>Únete a la partida</h1>
      <p>Escribe el código de seis caracteres que aparece en la televisión.</p>
      <input id="code-input" class="code-input" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Código de sala" placeholder="ABC123">
      <p class="error" role="alert">${error}</p>
      <button class="big-btn gold" type="submit">Continuar</button>
    </form>`;
  const input = $('#code-input');
  input.addEventListener('input', () => { input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
  $('#code-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = input.value.trim();
    if (code.length !== 6) { renderCodeEntry('El código tiene seis caracteres.'); return; }
    history.replaceState(null, '', `/join/${code}`);
    await showJoin(code);
  });
}

async function showJoin(code) {
  const info = await call('room:info', { code });
  if (!info.ok) { renderCodeEntry(info.error || 'No existe ninguna sala con ese código.'); return; }
  roomInfo = info;
  renderJoin(code);
}

function renderJoin(code, error = '') {
  const max = roomInfo?.cardsPerPlayer || 1;
  joinDraft.cards = Math.min(Math.max(joinDraft.cards, 1), max);
  view.className = 'view v-join';
  view.innerHTML = `
    <header class="join-head">${brand(true)}<span class="room-tag">Sala <b>${code}</b></span></header>
    <form class="join" id="join-form" novalidate>
      <label class="q" for="name">¿Cómo te llamas?</label>
      <input id="name" class="name-input" maxlength="18" autocomplete="nickname" enterkeyhint="done" placeholder="Tu nombre o apodo" value="${escapeHtml(joinDraft.name)}">
      <p class="q">Elige tu avatar</p>
      <div class="avatars" role="radiogroup" aria-label="Avatar">
        ${AVATARS.map((a) => `<button type="button" role="radio" class="avatar-opt" data-avatar="${a.id}" aria-checked="${a.id === joinDraft.avatar}" aria-label="${a.name}">${avatarSvg(a.id)}</button>`).join('')}
      </div>
      ${max > 1 ? `<p class="q">¿Cuántos cartones quieres?</p>
      <div class="count" role="radiogroup" aria-label="Número de cartones">
        ${Array.from({ length: max }, (_, i) => `<button type="button" role="radio" class="count-opt" data-count="${i + 1}" aria-checked="${i + 1 === joinDraft.cards}">${i + 1}</button>`).join('')}
      </div>` : '<p class="hint">En esta sala cada jugador recibe un cartón.</p>'}
      <p class="error" role="alert">${error}</p>
      <button class="big-btn gold" type="submit" id="join-btn">Unirme a la partida</button>
      ${roomInfo?.locked ? '<p class="hint">La sala está cerrada a nuevos jugadores en este momento.</p>' : ''}
    </form>`;
  view.querySelectorAll('.avatar-opt').forEach((b) => b.addEventListener('click', () => {
    joinDraft.avatar = b.dataset.avatar;
    view.querySelectorAll('.avatar-opt').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
    gsap.fromTo(b, { scale: 0.85 }, { scale: 1, duration: 0.5, ease: 'elastic.out(1, 0.5)', clearProps: 'transform' });
    vibrate(8);
  }));
  view.querySelectorAll('.count-opt').forEach((b) => b.addEventListener('click', () => {
    joinDraft.cards = Number(b.dataset.count);
    view.querySelectorAll('.count-opt').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
  }));
  $('#name').addEventListener('input', (e) => { joinDraft.name = e.target.value; });
  $('#join-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = joinDraft.name.trim();
    if (!name) { $('.error', view).textContent = 'Escribe tu nombre o un apodo.'; $('#name').focus(); return; }
    const btn = $('#join-btn');
    btn.disabled = true;
    btn.textContent = 'Uniéndote…';
    const res = await call('player:join', { code, name, avatar: joinDraft.avatar, cards: joinDraft.cards });
    if (!res.ok) { renderJoin(code, res.error || 'No se ha podido entrar.'); return; }
    write('bingo-play:name', name);
    write('bingo-play:avatar', joinDraft.avatar);
    session = { code, token: res.token, playerId: res.playerId };
    write(SESSION_KEY, session);
    applyState(res.state, { welcome: true });
  });
  requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'auto' }));
}

/* ---------- Waiting room ---------- */

function playersLine() {
  return `${state.playersCount} ${state.playersCount === 1 ? 'jugador' : 'jugadores'} en la sala · Sala ${state.code}`;
}

function renderWaiting({ welcome = false } = {}) {
  const me = state.me;
  view.className = 'view v-wait';
  view.innerHTML = `
    <header class="join-head">${brand(true)}${connDot()}</header>
    <section class="welcome">
      <div class="big-avatar">${avatarSvg(me.avatar)}</div>
      <p class="hello">¡Hola, ${escapeHtml(me.name)}!</p>
      <p class="sub">Ya tienes ${me.cards.length === 1 ? 'tu cartón' : `tus ${me.cards.length} cartones`}.</p>
      <p class="waiting"><span>Esperando a que comience la partida</span><i></i><i></i><i></i></p>
      <p class="count-players" id="count-players">${playersLine()}</p>
    </section>
    <section class="cards preview">${me.cards.map((c) => cardHtml(c, true)).join('')}</section>
    <button class="link-out" id="leave">Salir de la sala</button>`;
  $('#leave').addEventListener('click', leave);
  if (welcome) {
    gsap.from('.big-avatar', { scale: 0, rotation: -30, duration: 0.8, ease: 'back.out(2)' });
    gsap.from('.welcome p', { y: 20, opacity: 0, duration: 0.5, stagger: 0.1, delay: 0.2 });
    gsap.from('.cards.preview .card', { y: 30, opacity: 0, duration: 0.5, stagger: 0.08, delay: 0.4 });
    vibrate([15, 40, 15]);
  }
  cardsKey = '';
  requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'auto' }));
}

function connDot() {
  const on = socket.connected;
  return `<span class="conn ${on ? 'on' : 'off'}" id="conn"><i></i>${on ? 'Conectado' : 'Sin conexión'}</span>`;
}

/* ---------- Cards ---------- */

function cardHtml(card, preview = false) {
  const marks = new Set(state.me.marks[card.id] || []);
  const cells = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 9; c++) {
      const n = card.grid[r][c];
      if (n == null) { cells.push('<div class="cell empty" aria-hidden="true"></div>'); continue; }
      const on = marks.has(n);
      cells.push(`<button class="cell num ${on ? 'marked' : ''}" data-card="${card.id}" data-n="${n}" aria-pressed="${on}" aria-label="${n}${on ? ', marcado' : ''}" ${preview ? 'tabindex="-1" disabled' : ''}><span class="chip" aria-hidden="true"></span><span class="n ${needsUnderline(n) ? 'underline' : ''}">${n}</span></button>`);
    }
  }
  return `<article class="card" data-card="${card.id}">
    <header class="card-head">
      <span class="card-id">Cartón <b>${card.id}</b></span>
      <span class="badges" data-badges></span>
      <span class="card-count"><b data-count>${marks.size}</b>/15</span>
    </header>
    <div class="progress"><i data-progress style="transform:scaleX(${marks.size / 15})"></i></div>
    <div class="grid">${cells.join('')}</div>
  </article>`;
}

/* ---------- Game ---------- */

function renderGame() {
  view.className = 'view v-game';
  view.innerHTML = `
    <header class="g-head">
      <div class="g-top">
        <span class="me">${avatarSvg(state.me.avatar)}<b>${escapeHtml(state.me.name)}</b></span>
        <span class="g-meta">Partida ${state.game.gameNumber}</span>
        ${connDot()}
        <button class="icon-only" id="menu-btn" aria-label="Opciones"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></button>
      </div>
      <div class="g-ball">
        <div class="last" id="last"></div>
        <div class="last-info">
          <p class="phrase" id="phrase"></p>
          <div class="recent" id="recent" aria-label="Bolas anteriores"></div>
        </div>
      </div>
      <div class="hold" id="hold" role="status" hidden></div>
    </header>
    <section class="cards" id="cards"></section>
    <footer class="claim-bar">
      <button class="claim line" id="claim-line" data-claim="line"><span>¡LÍNEA!</span><small></small></button>
      <button class="claim bingo" id="claim-bingo" data-claim="bingo"><span>¡BINGO!</span><small></small></button>
    </footer>`;
  $('#cards').addEventListener('click', onCellTap);
  view.querySelectorAll('[data-claim]').forEach((b) => b.addEventListener('click', () => claim(b.dataset.claim)));
  $('#menu-btn').addEventListener('click', openMenu);
  cardsKey = '';
  updateGame();
  requestWakeLock();
  requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'auto' }));
}

function updateGame({ newBall = false } = {}) {
  if (!$('#cards')) return;
  const drawn = state.game.drawn;
  const last = drawn.at(-1);
  $('#last').innerHTML = last ? ballHtml(last, 'big') : '<span class="no-ball">Aún no ha salido ninguna bola</span>';
  $('#recent').innerHTML = drawn.slice(-6, -1).reverse().map((n) => ballHtml(n, 'mini')).join('');
  const text = last ? captionText(state.game.lastPhrase) : '';
  const phraseEl = $('#phrase');
  if (phraseEl.textContent !== text) {
    phraseEl.textContent = text;
    if (text) gsap.fromTo(phraseEl, { y: 8, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6, ease: 'power3.out' });
  }
  if (newBall && last) {
    gsap.fromTo('#last .ball-css', { scale: 0.3, rotation: -200 }, { scale: 1, rotation: 0, duration: 0.7, ease: 'back.out(1.8)' });
    announce(`Ha salido el ${last}`);
  }
  const key = state.me.cards.map((c) => c.id).join();
  if (key !== cardsKey) {
    $('#cards').innerHTML = state.me.cards.map((c) => cardHtml(c)).join('');
    cardsKey = key;
  } else {
    syncMarks();
  }
  if (state.status === 'finished' && !$('.finished')) showFinished();
  updateCardMeta();
  updateClaimBar();
  updateHold();
}

function syncMarks() {
  for (const card of state.me.cards) {
    const marks = new Set(state.me.marks[card.id] || []);
    view.querySelectorAll(`.card[data-card="${card.id}"] .cell.num`).forEach((cell) => {
      const on = marks.has(Number(cell.dataset.n));
      if (on !== cell.classList.contains('marked')) setCellMarked(cell, on, { animate: true });
    });
  }
}

function setCellMarked(cell, on, { animate = false } = {}) {
  cell.classList.toggle('marked', on);
  cell.setAttribute('aria-pressed', String(on));
  cell.setAttribute('aria-label', `${cell.dataset.n}${on ? ', marcado' : ''}`);
  if (!animate) return;
  const chip = $('.chip', cell);
  if (on) {
    gsap.fromTo(chip, { scale: 1.7, y: -16, opacity: 0 }, { scale: 1, y: 0, opacity: 1, duration: 0.6, ease: 'bounce.out', clearProps: 'transform,opacity' });
    gsap.fromTo(cell, { scale: 0.9 }, { scale: 1, duration: 0.35, ease: 'power2.out', clearProps: 'transform' });
  } else {
    gsap.fromTo(chip, { scale: 1, opacity: 1 }, { scale: 0.4, opacity: 0, duration: 0.22, clearProps: 'transform,opacity' });
  }
}

function rowComplete(card, marks) {
  return card.grid.some((row) => row.filter((n) => n != null).every((n) => marks.has(n)));
}

function updateCardMeta() {
  for (const card of state.me.cards) {
    const el = view.querySelector(`.card[data-card="${card.id}"]`);
    if (!el) continue;
    const marks = new Set(state.me.marks[card.id] || []);
    const line = rowComplete(card, marks);
    $('[data-count]', el).textContent = marks.size;
    $('[data-progress]', el).style.transform = `scaleX(${marks.size / 15})`;
    $('[data-badges]', el).innerHTML = marks.size === 15 ? '<span class="badge bingo">¡Bingo!</span>' : line ? '<span class="badge line">Línea</span>' : '';
    el.classList.toggle('has-line', line);
    el.classList.toggle('has-bingo', marks.size === 15);
  }
}

let cooldownTimer;
function updateClaimBar() {
  const cooldown = Math.max(0, (state.me.cooldownUntil || 0) - Date.now());
  for (const kind of ['line', 'bingo']) {
    const btn = $(`#claim-${kind}`);
    if (!btn) continue;
    const prize = state.prizes[kind];
    const closed = prize.status === 'closed' || (kind === 'line' && state.prizes.bingo.status !== 'open');
    btn.disabled = state.status !== 'playing' || closed || cooldown > 0 || !!claimPending || !state.game.drawn.length;
    const small = $('small', btn);
    if (prize.status === 'closed' && prize.winners.length) {
      small.textContent = prize.winners.some((w) => w.playerId === state.me.id) ? '¡Es tuya!' : prize.winners.map((w) => w.name).join(', ');
    } else small.textContent = cooldown > 0 ? `Espera ${Math.ceil(cooldown / 1000)} s` : '';
  }
  clearTimeout(cooldownTimer);
  if (cooldown > 0) cooldownTimer = setTimeout(updateClaimBar, 500);
}

let claimText = '';
const HOLD_TEXT = {
  prize: 'Partida detenida: se está comprobando un premio…',
  invalid: 'Partida detenida un momento…',
  celebration: '¡Premio concedido! La partida sigue enseguida.',
};

function updateHold() {
  const el = $('#hold');
  if (!el) return;
  if (!state.hold) { el.hidden = true; el.textContent = ''; claimText = ''; return; }
  el.hidden = false;
  el.textContent = (state.hold === 'prize' && claimText) || HOLD_TEXT[state.hold] || HOLD_TEXT.prize;
}

/* ---------- Interaction ---------- */

async function onCellTap(e) {
  const cell = e.target.closest('.cell.num');
  if (!cell || state.status !== 'playing') return;
  const cardId = cell.dataset.card;
  const n = Number(cell.dataset.n);
  const marked = !cell.classList.contains('marked');
  if (marked && state.settings.marking === 'assisted' && !state.game.drawn.includes(n)) { rejectMark(cell); return; }
  const list = new Set(state.me.marks[cardId] || []);
  if (marked) list.add(n); else list.delete(n);
  state.me.marks[cardId] = [...list];
  setCellMarked(cell, marked, { animate: true });
  updateCardMeta();
  vibrate(marked ? 12 : 6);
  const res = await call('player:mark', { cardId, number: n, marked });
  if (res.ok) return;
  const back = new Set(state.me.marks[cardId]);
  if (marked) back.delete(n); else back.add(n);
  state.me.marks[cardId] = [...back];
  setCellMarked(cell, !marked);
  updateCardMeta();
  if (res.reason === 'not-drawn') rejectMark(cell);
  else if (res.error) toast(res.error);
}

function rejectMark(cell) {
  cell.classList.add('reject');
  gsap.fromTo(cell, { x: -7 }, { x: 0, duration: 0.5, ease: 'elastic.out(1.2, 0.3)', clearProps: 'transform', onComplete: () => cell.classList.remove('reject') });
  vibrate([25, 40, 25]);
  toast(`El ${cell.dataset.n} todavía no ha salido.`, 2200);
}

async function claim(kind) {
  if (claimPending) return;
  claimPending = kind;
  updateClaimBar();
  vibrate([20, 30, 60]);
  const label = kind === 'line' ? 'línea' : 'bingo';
  openSheet(`<div class="checking"><span class="spinner big"></span><h2>¡Has cantado ${label}!</h2><p>Comprobando tu cartón…</p></div>`, { cls: 'center' });
  const res = await call('player:claim', { kind });
  if (res.ok) return; // The verdict arrives with the "prize" event.
  claimPending = null;
  if (res.reason === 'invalid') {
    state.me.cooldownUntil = res.until || 0;
    const missing = res.missing || [];
    const unmarked = res.unmarked || [];
    openSheet(`
      <h2>Todavía no es ${label}</h2>
      ${missing.length ? `<p>${missing.length === 1 ? 'Te falta este número por salir:' : 'Te faltan estos números por salir:'}</p><div class="chips">${missing.map((n) => ballHtml(n, 'mini')).join('')}</div>` : ''}
      ${unmarked.length ? `<p>Ya han salido, pero no los has marcado:</p><div class="chips">${unmarked.map((n) => ballHtml(n, 'mini')).join('')}</div>` : ''}
      <button class="big-btn" data-close>Seguir jugando</button>`, { cls: 'invalid' });
    vibrate([40, 60, 40]);
  } else {
    closeSheet();
    toast(res.message || res.error || 'No se ha podido cantar ahora.');
  }
  updateClaimBar();
}

function openMenu() {
  const modes = { manual: 'manual tradicional', assisted: 'manual asistido', auto: 'automático' };
  openSheet(`
    <h2>Opciones</h2>
    <label class="opt-row"><span>Vibración al marcar</span><input type="checkbox" id="opt-vibrate" ${prefs.vibrate ? 'checked' : ''}></label>
    <p class="hint">Marcado ${modes[state.settings.marking]} · Sala ${state.code}</p>
    <button class="big-btn" data-close>Cerrar</button>
    <button class="link-out" id="leave2">Salir de la sala</button>`, {
    onOpen: (sheet) => {
      $('#opt-vibrate', sheet).addEventListener('change', (e) => { prefs.vibrate = e.target.checked; write(PREFS_KEY, prefs); vibrate(15); });
      $('#leave2', sheet).addEventListener('click', () => { closeSheet(); leave(); });
    },
  });
}

function leave() {
  const code = state?.code || session?.code;
  write(SESSION_KEY, null);
  session = null;
  location.href = code ? `/join/${code}` : '/play';
}

function showFinished(p = null) {
  const winners = p?.winners || state.prizes.bingo.winners;
  const names = winners.map((w) => w.name).join(' y ');
  const el = document.createElement('div');
  el.className = 'finished';
  el.innerHTML = `<p>${names ? `¡Bingo de ${escapeHtml(names)}!` : 'La partida ha terminado'}</p><small>${state.game.drawn.length} bolas · Esperando a la siguiente partida…</small>`;
  $('.finished')?.remove();
  $('#cards')?.prepend(el);
}

/* ---------- State & events ---------- */

function applyState(next, { welcome = false } = {}) {
  if (!next || next.seq < lastSeq) return;
  const prevStatus = state?.status;
  const prevDeal = state?.me.cards.map((c) => c.id).join();
  lastSeq = next.seq;
  state = next;
  const deal = state.me.cards.map((c) => c.id).join();
  if (state.status === 'lobby') {
    if (welcome || prevStatus !== 'lobby' || prevDeal !== deal || !view.classList.contains('v-wait')) {
      renderWaiting({ welcome: welcome || (!!prevStatus && prevDeal !== deal) });
    } else if ($('#count-players')) {
      $('#count-players').textContent = playersLine();
    }
  } else if (!view.classList.contains('v-game')) {
    renderGame();
    if (prevStatus === 'lobby') { toast('¡Empieza la partida!'); vibrate([30, 50, 30]); }
  } else {
    updateGame();
  }
  updateConn();
}

function fresh(e) {
  if (!e || seenEvents.has(e.id)) return false;
  seenEvents.add(e.id);
  if (seenEvents.size > 500) seenEvents.delete(seenEvents.values().next().value);
  return true;
}

socket.on('state', (s) => applyState(s));

socket.on('ball', (b) => {
  if (!fresh(b) || !state || state.status === 'lobby') return;
  if (!state.game.drawn.includes(b.number)) state.game.drawn.push(b.number);
  state.game.lastPhrase = b.phrase;
  updateGame({ newBall: true });
  vibrate(10);
});

socket.on('claim', (c) => {
  if (!fresh(c) || !state || c.playerId === state.me.id) return;
  claimText = `${c.name} canta ${c.kind === 'line' ? 'línea' : 'bingo'}… comprobando`;
  const el = $('#hold');
  if (el) { el.hidden = false; el.textContent = claimText; }
});

socket.on('prize', (p) => {
  if (!fresh(p) || !state) return;
  const label = p.kind === 'line' ? 'la línea' : 'el bingo';
  claimText = '';
  const mine = p.winners.some((w) => w.playerId === state.me.id);
  if (claimPending === p.kind || mine) claimPending = null;
  const names = p.winners.map((w) => w.name);
  if (mine) {
    const others = p.winners.filter((w) => w.playerId !== state.me.id).map((w) => w.name);
    openSheet(`
      <div class="win">
        <div class="big-avatar">${avatarSvg(state.me.avatar)}</div>
        <h2>¡Enhorabuena!</h2>
        <p class="win-sub">Has ganado ${label}.</p>
        ${others.length ? `<p class="hint">Empate con ${others.map(escapeHtml).join(', ')}.</p>` : ''}
        <button class="big-btn gold" data-close>${p.kind === 'bingo' ? 'Ver resultado' : 'Seguir jugando'}</button>
      </div>`, { cls: 'center win-sheet' });
    gsap.from('.win .big-avatar', { scale: 0, rotation: -40, duration: 0.8, ease: 'back.out(2)' });
    vibrate([60, 40, 60, 40, 120]);
    confetti({ particleCount: p.kind === 'bingo' ? 180 : 100, spread: 90, origin: { y: 0.6 }, colors: ['#FFCA45', '#FFE08A', '#2F7BFF', '#EF4444', '#1FBF8F'] });
  } else {
    if ($('.checking')) closeSheet();
    toast(`${names.join(' y ')} ${names.length > 1 ? 'han' : 'ha'} ganado ${label}.`, 5000);
  }
  if (p.kind === 'bingo') showFinished(p);
  updateClaimBar();
});

socket.on('game', (g) => {
  if (!fresh(g)) return;
  if (g.event === 'continue') updateHold();
  if (g.event === 'new') { closeSheet(); toast('Nueva partida: tienes cartones nuevos.'); }
});

socket.on('kicked', () => {
  const code = state?.code || urlCode;
  write(SESSION_KEY, null);
  session = null;
  state = null;
  closeSheet();
  view.className = 'view v-entry';
  view.innerHTML = `${brand()}
    <section class="entry"><h1>Has salido de la sala</h1><p>El anfitrión te ha retirado de la partida.</p>
    <a class="big-btn gold" href="${code ? `/join/${code}` : '/play'}">Volver a entrar</a></section>`;
});

function updateConn() {
  const on = socket.connected;
  $('#conn-banner').hidden = on || !session;
  const el = $('#conn');
  if (el) { el.className = `conn ${on ? 'on' : 'off'}`; el.innerHTML = `<i></i>${on ? 'Conectado' : 'Sin conexión'}`; }
}

socket.on('connect', async () => {
  updateConn();
  if (session) {
    const res = await call('player:resume', { code: session.code, token: session.token });
    if (res.ok) { applyState(res.state); return; }
    write(SESSION_KEY, null);
    session = null;
    toast('Tu sesión anterior ha terminado. Vuelve a unirte.');
  }
  if (!state && !view.classList.contains('v-join')) {
    if (urlCode) await showJoin(urlCode);
    else if (!view.classList.contains('v-entry')) renderCodeEntry();
  }
});
socket.on('disconnect', updateConn);
socket.io.on('reconnect_attempt', updateConn);

/* ---------- Screen wake lock (optional; some browsers only allow it over HTTPS) ---------- */

async function requestWakeLock() {
  if (!('wakeLock' in navigator) || document.visibilityState !== 'visible' || wakeLock) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch { /* Not available over plain http on some browsers; the game keeps working. */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (state?.status === 'playing') requestWakeLock();
  if (!socket.connected) socket.connect();
});

if (!session && !urlCode) renderCodeEntry();
else view.innerHTML = '<div class="loading"><span class="spinner big"></span><p>Conectando con la partida…</p></div>';

window.__play = { socket, get state() { return state; }, get session() { return session; } };
