import '@fontsource-variable/outfit';
import '@fontsource/sora/600.css';
import '@fontsource/sora/700.css';
import '@fontsource/sora/800.css';
import './styles/index.css';
import { gsap } from 'gsap';
import { BingoEngine, PHASES } from './core/BingoEngine.js';
import { StorageManager } from './services/StorageManager.js';
import { SpeechManager } from './services/SpeechManager.js';
import { AudioManager } from './services/AudioManager.js';
import { BingoDrum, webglAvailable } from './components/BingoDrum.js';
import { FallbackDrum } from './components/FallbackDrum.js';
import { Board, cssBall } from './components/Board.js';
import { Celebrations } from './components/Celebrations.js';
import { CardsView, cardMarkup } from './components/CardsView.js';
import { Dialog } from './components/Dialog.js';
import { SettingsPanel, DEFAULT_SETTINGS } from './components/Settings.js';
import { icon } from './utils/icons.js';
import { RemoteGame } from './core/RemoteGame.js';
import { HostConnection } from './services/HostConnection.js';
import { Announcer, captionText } from './services/Announcer.js';
import { Lobby } from './components/Lobby.js';
import { openPhraseEditor } from './components/PhraseEditor.js';
import { avatarSvg } from './shared/avatars.js';

// Keep animation timing tied to wall-clock time so the sequence stays in sync on slow GPUs.
gsap.ticker.lagSmoothing(0);

const storage = new StorageManager();
const settings = { ...DEFAULT_SETTINGS, ...storage.read('settings', {}) };
const localEngine = new BingoEngine(storage.read('game'));
let engine = localEngine;
const conn = new HostConnection(storage);
const announcer = new Announcer(storage, settings);
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const speech = new SpeechManager(settings);
const audio = new AudioManager(settings);
audio.preload();
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const animationsOn = () => settings.animations && !prefersReducedMotion.matches;
const hasWebGL = webglAvailable();

const app = document.querySelector('#app');
app.innerHTML = `
<main id="home" class="screen home" aria-labelledby="home-logo">
  <header class="home-top">
    <div class="home-top-actions">
      <button class="icon-btn" data-act="settings" aria-label="Configuración" title="Configuración">${icon('settings')}</button>
      <button class="icon-btn" data-act="fullscreen" aria-label="Pantalla completa" title="Pantalla completa (F)">${icon('maximize')}</button>
    </div>
  </header>
  <section class="home-hero">
    <div class="home-copy">
      <h1 class="logo" id="home-logo" aria-label="Belingo">
        <span class="logo-word" aria-hidden="true">${[...'BELINGO'].map((c) => `<span>${c}</span>`).join('')}</span>
        <span class="logo-ball ball-css" style="--ball-color:#E8B430" aria-hidden="true"><span>90</span></span>
      </h1>
      <p class="tagline">La casa siempre gana. <em>Y la casa es de Beli.</em></p>
      <div class="home-actions">
        <button class="btn btn-gold btn-xl" data-act="new">${icon('play', 22)}<span>Nueva partida</span></button>
        <button class="btn btn-ghost btn-xl" data-act="continue" hidden>${icon('history', 22)}<span>Continuar partida</span><small id="continue-meta"></small></button>
      </div>
      <nav class="home-links" aria-label="Más opciones">
        <button class="link-btn" data-act="cards">${icon('grid', 18)}<span>Generador de cartones</span></button>
        <button class="link-btn" data-act="settings">${icon('settings', 18)}<span>Configuración</span></button>
      </nav>
    </div>
    <div class="home-drum" id="home-drum" aria-hidden="true"></div>
  </section>
</main>

<main id="game" class="screen game" hidden aria-label="Partida de bingo">
  <header class="topbar">
    <button class="brand-mini" data-act="home" aria-label="Volver al inicio" title="Volver al inicio">BELINGO<span>90</span></button>
    <div class="meta">
      <div class="meta-item"><span>Partida</span><strong id="g-num">1</strong></div>
      <div class="meta-item"><span>Extraídas</span><strong><b id="g-count">0</b><em>/90</em></strong></div>
      <div class="progress" aria-hidden="true"><i id="g-progress"></i></div>
      <div class="meta-item meta-line" id="g-line-flag" hidden><span>Línea</span><strong>${icon('check', 16)}Cantada</strong></div>
    </div>
    <div class="topbar-actions">
      <button class="room-chip" id="room-chip" data-act="room" hidden></button>
      <button class="mode-chip" id="mode-chip" data-act="toggle-mode" title="Cambiar modo (A)"></button>
      <button class="icon-btn" id="mute-btn" data-act="mute" title="Silenciar (M)"></button>
      <button class="icon-btn" id="pause-btn" data-act="pause" aria-label="Pausar partida" title="Pausar partida">${icon('pause')}</button>
      <button class="icon-btn" data-act="settings" aria-label="Configuración" title="Configuración">${icon('settings')}</button>
      <button class="icon-btn" data-act="fullscreen" aria-label="Pantalla completa" title="Pantalla completa (F)">${icon('maximize')}</button>
    </div>
  </header>
  <section class="stage" aria-label="Bombo y bola actual">
    <div class="stage-3d" id="stage-3d">
      <div class="ball-caption" id="ball-caption" aria-hidden="true"></div>
    </div>
    <div class="stage-foot">
      <div class="recent"><span class="label">Anteriores</span><div id="recent" class="recent-balls"></div></div>
      <div class="remaining"><strong id="g-remaining">90</strong><span>en el bombo</span></div>
    </div>
  </section>
  <section class="board-wrap" aria-label="Tablero de números"><ol class="board" id="board"></ol></section>
  <footer class="controls">
    <button class="draw-btn" id="draw-btn" data-act="draw">
      <span class="draw-ring" aria-hidden="true">
        <svg viewBox="0 0 48 48"><circle class="ring-track" cx="24" cy="24" r="21"/><circle class="ring-fill" id="ring-fill" cx="24" cy="24" r="21" pathLength="100"/></svg>
        <span class="draw-icon" id="draw-icon">${icon('play', 20)}</span>
      </span>
      <span class="draw-text"><span id="draw-label">Extraer bola</span><small id="draw-sub">Espacio</small></span>
    </button>
    <button class="ctrl" id="auto-btn" data-act="toggle-auto" aria-keyshortcuts="A"></button>
    <button class="ctrl" id="line-btn" data-act="line" aria-keyshortcuts="L">${icon('line')}<span>Línea</span></button>
    <button class="ctrl ctrl-bingo" id="bingo-btn" data-act="bingo" aria-keyshortcuts="B">${icon('trophy')}<span>Bingo</span></button>
    <button class="ctrl" id="history-btn" data-act="history" aria-keyshortcuts="H">${icon('history')}<span>Historial</span></button>
    <button class="ctrl" id="repeat-btn" data-act="repeat" aria-keyshortcuts="R">${icon('repeat')}<span>Repetir</span></button>
    <button class="ctrl ctrl-danger" id="restart-btn" data-act="restart">${icon('restart')}<span>Reiniciar</span></button>
  </footer>
</main>

<main id="cards" class="screen cards-screen" hidden></main>
<main id="lobby" class="screen lobby" hidden aria-label="Sala de espera"></main>
<div id="claim-overlay" class="claim-overlay" hidden role="alertdialog" aria-live="assertive"></div>
<div id="wipe" class="wipe" aria-hidden="true"></div>
<div id="celebration" class="celebration" hidden></div>
<div id="announcer" class="sr-only" aria-live="assertive" aria-atomic="true"></div>
<div id="toast" class="toast" role="status" hidden></div>
`;

const $ = (sel) => document.querySelector(sel);
const screens = { home: $('#home'), game: $('#game'), cards: $('#cards'), lobby: $('#lobby') };
const board = new Board($('#board'));
const dialog = new Dialog();
const celebrations = new Celebrations($('#celebration'), { reducedMotion: () => !animationsOn() });
let cardsView = null;
let homeDrum = null;
let gameDrum = null;
let currentScreen = 'home';
let busy = false;
let autoRunning = false;
let countdown = null;
let claimResume = null;
let lobby = null;
let announcedStartKey = null;
const seenEvents = new Set();

const DrumClass = hasWebGL ? BingoDrum : FallbackDrum;

function save() { if (!engine.remote) storage.write('game', engine.serialize()); }
function saveSettings() { storage.write('settings', settings); }

function announce(text) {
  const el = $('#announcer');
  el.textContent = '';
  requestAnimationFrame(() => { el.textContent = text; });
}

let toastTimer;
function toast(text, ms = 3200) {
  const el = $('#toast');
  el.textContent = text;
  el.hidden = false;
  gsap.fromTo(el, { y: 20, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3 });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => gsap.to(el, { opacity: 0, y: 10, duration: 0.3, onComplete: () => { el.hidden = true; } }), ms);
}

/* ---------- Screens ---------- */

function ensureHomeDrum() {
  if (homeDrum) return;
  homeDrum = new DrumClass($('#home-drum'), { hero: false, quality: settings.quality });
  homeDrum.setNumbers(Array.from({ length: 90 }, (_, i) => i + 1));
}

function ensureGameDrum() {
  if (gameDrum) return;
  gameDrum = new DrumClass($('#stage-3d'), { hero: true, quality: settings.quality });
  syncDrum();
}

function syncDrum() {
  if (!gameDrum) return;
  gameDrum.setNumbers(engine.hasGame ? engine.pending : Array.from({ length: 90 }, (_, i) => i + 1));
  gameDrum.showHero(engine.last);
}

function show(name) {
  currentScreen = name;
  Object.entries(screens).forEach(([key, el]) => { el.hidden = key !== name; });
  homeDrum?.setActive(name === 'home');
  gameDrum?.setActive(name === 'game');
  if (name === 'home') { ensureHomeDrum(); updateHome(); }
  if (name === 'game') { ensureGameDrum(); }
}

function inLobby() {
  return !!engine.remote && engine.status === 'lobby' && !!engine.room && engine.room.settings.cardMode !== 'physical';
}

function updateHome() {
  const btn = document.querySelector('[data-act="continue"]');
  const playing = engine.hasGame && !engine.isFinished;
  btn.hidden = !playing && !inLobby();
  btn.querySelector('span').textContent = playing ? 'Continuar partida' : 'Volver a la sala';
  $('#continue-meta').textContent = playing
    ? `Partida ${engine.state.gameNumber} · ${engine.drawn.length}/90`
    : inLobby() ? `Sala ${engine.room.code} · ${engine.room.players.length} jugadores` : '';
}

async function enterGame({ cinematic = true } = {}) {
  if (!animationsOn() || !cinematic) {
    show('game');
    renderGame();
    announceGameStart();
    return;
  }
  const wipe = $('#wipe');
  const tl = gsap.timeline();
  tl.to('.home-copy > *', { y: -30, opacity: 0, duration: 0.35, stagger: 0.05, ease: 'power2.in' }, 0)
    .to('#home-drum', { scale: 1.25, opacity: 0, duration: 0.55, ease: 'power2.in' }, 0)
    .set(wipe, { display: 'block', clipPath: 'circle(0% at 70% 50%)' }, 0.15)
    .to(wipe, { clipPath: 'circle(150% at 70% 50%)', duration: 0.6, ease: 'power3.in' }, 0.15);
  await tl;
  show('game');
  renderGame();
  announceGameStart();
  gsap.set(['.home-copy > *', '#home-drum'], { clearProps: 'all' });
}

function announceGameStart() {
  if (engine.drawn.length || engine.isFinished) return;
  const key = `${engine.state.gameNumber}-${engine.state.startedAt}`;
  if (announcedStartKey === key) return;
  announcedStartKey = key;
  announce('Empieza la partida. ¡Mucha suerte!');
  speech.speakStatus('Empieza la partida. ¡Mucha suerte!');
  const tl2 = gsap.timeline();
  tl2.to(wipe, { clipPath: 'circle(0% at 30% 50%)', duration: 0.6, ease: 'power3.out' }, 0)
    .set(wipe, { display: 'none' })
    .from('.topbar', { y: -70, opacity: 0, duration: 0.5, ease: 'power3.out', clearProps: 'all' }, 0.1)
    .from('.controls > *', { y: 60, opacity: 0, duration: 0.5, stagger: 0.04, ease: 'power3.out', clearProps: 'all' }, 0.15)
    .from('.stage', { x: -40, opacity: 0, duration: 0.7, ease: 'power3.out', clearProps: 'all' }, 0.1);
  board.intro();
}

/* ---------- Rendering ---------- */

function renderRecent(animate = false) {
  const prev = engine.drawn.slice(-6, -1).reverse();
  const el = $('#recent');
  el.innerHTML = prev.length ? prev.map((n) => cssBall(n)).join('') : '<span class="recent-empty">—</span>';
  if (animate && prev.length && animationsOn()) {
    gsap.fromTo(el.firstElementChild, { scale: 0, x: -30 }, { scale: 1, x: 0, duration: 0.5, ease: 'back.out(2.4)' });
    gsap.fromTo([...el.children].slice(1), { x: -40 }, { x: 0, duration: 0.45, ease: 'power3.out' });
  }
}

function renderCounts() {
  $('#g-num').textContent = engine.state.gameNumber || 1;
  $('#g-count').textContent = engine.drawn.length;
  $('#g-remaining').textContent = engine.remaining;
  $('#g-progress').style.transform = `scaleX(${engine.drawn.length / 90})`;
  $('#g-line-flag').hidden = !engine.state.lineGranted;
}

function renderControls() {
  const phase = engine.phase;
  const auto = settings.mode === 'auto';
  const drawBtn = $('#draw-btn');
  let label = 'Extraer bola';
  let sub = 'Espacio';
  let ic = 'play';
  if (engine.isFinished) { label = 'Nueva partida'; sub = engine.state.bingoGranted ? 'Bingo cantado' : '90 bolas extraídas'; ic = 'plus'; }
  else if (auto && autoRunning) { label = 'Pausar'; sub = busy ? 'Extrayendo…' : `Siguiente en ${settings.autoInterval} s`; ic = 'pause'; }
  else if (busy) { label = 'Extrayendo…'; sub = 'Un momento'; }
  else if (auto && !autoRunning) { label = engine.drawn.length ? 'Reanudar' : 'Empezar'; sub = `Automático · ${settings.autoInterval} s`; }
  $('#draw-label').textContent = label;
  $('#draw-sub').textContent = sub;
  $('#draw-icon').innerHTML = icon(ic, 20);
  drawBtn.classList.toggle('is-auto', auto && autoRunning);
  drawBtn.setAttribute('aria-label', `${label}. ${sub}`);

  const autoBtn = $('#auto-btn');
  autoBtn.innerHTML = auto
    ? `${icon('hand')}<span>Manual</span>`
    : `${icon('timer')}<span>Automático</span>`;
  autoBtn.setAttribute('aria-pressed', String(auto));
  autoBtn.setAttribute('aria-label', auto ? 'Pasar a modo manual' : 'Activar modo automático');

  const chip = $('#mode-chip');
  chip.className = `mode-chip ${auto ? (autoRunning ? 'is-running' : 'is-paused') : ''}`;
  chip.innerHTML = auto
    ? `<i></i>${autoRunning ? `Automático · ${settings.autoInterval} s` : 'Automático en pausa'}`
    : '<i></i>Manual';
  const muted = settings.muted;
  $('#mute-btn').innerHTML = icon(muted ? 'mute' : 'volume');
  $('#mute-btn').setAttribute('aria-label', muted ? 'Activar sonido' : 'Silenciar');
  $('#mute-btn').classList.toggle('is-off', muted);
  const paused = phase === PHASES.PAUSADO;
  const pauseBtn = $('#pause-btn');
  pauseBtn.innerHTML = icon(paused ? 'play' : 'pause');
  pauseBtn.disabled = busy || engine.isFinished || phase === PHASES.INICIO;
  pauseBtn.setAttribute('aria-label', paused ? 'Reanudar partida' : 'Pausar partida');
  pauseBtn.title = paused ? 'Reanudar partida' : 'Pausar partida';

  const noBalls = !engine.drawn.length;
  const checkingPrize = engine.remote && engine.onHold;
  $('#line-btn').disabled = busy || checkingPrize || noBalls || engine.state.lineGranted || engine.isFinished && engine.state.bingoGranted;
  $('#bingo-btn').disabled = busy || checkingPrize || noBalls || (engine.isFinished && engine.state.bingoGranted);
  $('#repeat-btn').disabled = busy || noBalls;
  $('#history-btn').disabled = busy || noBalls;
  $('#restart-btn').disabled = noBalls || busy;
  $('#restart-btn').title = noBalls ? 'Todavía no hay ninguna bola que reiniciar' : 'Reiniciar la partida';
  $('#history-btn').title = noBalls ? 'Todavía no hay bolas en el historial' : 'Ver el historial completo';
  $('#line-btn').title = engine.state.lineGranted ? 'La línea ya ha sido concedida' : noBalls ? 'Extrae una bola para poder cantar línea' : 'Comprobar línea';
  $('#bingo-btn').title = noBalls ? 'Extrae una bola para poder cantar bingo' : 'Comprobar bingo';
  drawBtn.disabled = checkingPrize || busy && !(auto && autoRunning);
  $('#line-btn').classList.toggle('is-done', engine.state.lineGranted);
  if (phase === PHASES.FINALIZADO) setRing(0);
}

function renderGame() {
  announcer.startGame(`${engine.state.gameNumber}-${engine.state.startedAt}`);
  board.render(engine.drawn, engine.last);
  renderRecent();
  renderCounts();
  renderControls();
  renderRoomChip();
  if (engine.last && !$('#ball-caption').textContent) {
    setTimeout(() => { if (!busy && engine.last) showCaption(announcer.phraseFor(engine.last), { animate: false }); }, 900);
  }
}

/* ---------- Announcer caption ---------- */

function showCaption(phrase, { animate = true } = {}) {
  const el = $('#ball-caption');
  const text = captionText(phrase);
  el.innerHTML = '';
  if (!text) return;
  const rect = gameDrum?.heroScreenRect();
  const stage = $('#stage-3d').getBoundingClientRect();
  el.classList.toggle('long', text.length > 26);
  el.innerHTML = text.split(/(\s+)/).map((w) => `<span class="w">${esc(w)}</span>`).join('');
  if (rect) {
    const cx = rect.x - stage.left;
    const width = Math.min(Math.max(rect.r * 3.2, 260), stage.width - 16);
    el.style.maxWidth = `${width}px`;
    el.style.left = `${Math.min(Math.max(cx, width / 2 + 8), stage.width - width / 2 - 8)}px`;
    // Keep long phrases inside the stage, even if that means overlapping the bottom of the ball.
    el.style.top = `${Math.min(rect.y - stage.top + rect.r * 1.04, stage.height - el.offsetHeight - 10)}px`;
  } else {
    el.style.left = '70%';
    el.style.top = '78%';
  }
  if (animate && animationsOn()) {
    gsap.fromTo(el.querySelectorAll('.w'), { y: 18, opacity: 0, filter: 'blur(6px)' }, { y: 0, opacity: 1, filter: 'blur(0px)', duration: 0.6, stagger: 0.07, ease: 'power3.out' });
  }
}

function hideCaption() {
  const el = $('#ball-caption');
  if (!el.textContent) return;
  if (animationsOn()) gsap.to(el, { opacity: 0, y: 10, duration: 0.25, onComplete: () => { el.innerHTML = ''; gsap.set(el, { clearProps: 'opacity,transform' }); } });
  else el.innerHTML = '';
}

/* ---------- Room (multiplayer) ---------- */

function renderRoomChip() {
  const chip = $('#room-chip');
  const room = engine.room;
  const show = !!engine.remote && !!room && room.settings.cardMode !== 'physical';
  chip.hidden = !show;
  if (!show) return;
  const faces = room.players.slice(0, 4).map((p) => avatarSvg(p.avatar)).join('');
  chip.innerHTML = `<span class="faces">${faces}</span><span>${room.players.length} ${room.players.length === 1 ? 'jugador' : 'jugadores'} · ${room.code}</span>`;
  chip.setAttribute('aria-label', `Sala ${room.code}, ${room.players.length} jugadores. Ver código QR y jugadores`);
}

/* ---------- Auto mode ---------- */

function setRing(progress) {
  $('#ring-fill').style.strokeDashoffset = String(100 - progress * 100);
}

function cancelCountdown() {
  if (countdown) cancelAnimationFrame(countdown.raf);
  countdown = null;
  setRing(0);
}

function scheduleNext() {
  cancelCountdown();
  if (settings.mode !== 'auto' || !autoRunning || !engine.canDraw() || dialog.isOpen || currentScreen !== 'game') return;
  const duration = settings.autoInterval * 1000;
  const start = performance.now();
  const tick = (now) => {
    const p = Math.min(1, (now - start) / duration);
    setRing(p);
    const left = Math.ceil((duration - (now - start)) / 1000);
    $('#draw-sub').textContent = `Siguiente en ${Math.max(0, left)} s`;
    if (p >= 1) { countdown = null; draw(); return; }
    countdown.raf = requestAnimationFrame(tick);
  };
  countdown = { raf: requestAnimationFrame(tick) };
}

function startAuto() {
  if (engine.isFinished) return;
  settings.mode = 'auto';
  saveSettings();
  engine.resume();
  autoRunning = true;
  renderControls();
  if (!busy) {
    if (!engine.drawn.length) draw();
    else scheduleNext();
  }
}

function pauseAuto({ silent = false } = {}) {
  if (!autoRunning) return;
  autoRunning = false;
  cancelCountdown();
  if (!busy) engine.pause();
  save();
  renderControls();
  if (!silent) {
    announce('Partida en pausa');
    speech.speakStatus('Partida en pausa.');
  }
}

function togglePause() {
  if (busy || engine.isFinished) return;
  if (engine.phase === PHASES.PAUSADO) {
    if (settings.mode === 'auto') {
      startAuto();
    } else {
      engine.resume();
      save();
      renderControls();
    }
    announce('Partida reanudada');
    speech.speakStatus('Se reanuda la partida.');
    return;
  }
  autoRunning = false;
  cancelCountdown();
  if (!engine.pause()) return;
  save();
  renderControls();
  announce('Partida en pausa');
  speech.speakStatus('Partida en pausa.');
}

function setMode(mode) {
  if (mode === settings.mode) return;
  if (mode === 'manual') {
    pauseAuto({ silent: true });
    engine.resume();
    settings.mode = 'manual';
    saveSettings();
    renderControls();
    toast('Modo manual: pulsa Espacio para extraer cada bola.');
  } else {
    startAuto();
    toast(`Modo automático: una bola cada ${settings.autoInterval} segundos.`);
  }
}

/* ---------- Drawing ---------- */

async function draw() {
  if (busy) return;
  if (engine.isFinished) { confirmNewGame(); return; }
  if (engine.phase === PHASES.PAUSADO) {
    if (settings.mode === 'auto') { startAuto(); return; }
    engine.resume();
  }
  if (!engine.canDraw()) {
    if (engine.remote && engine.onHold) toast('La partida está detenida mientras se comprueba un premio.');
    return;
  }
  busy = true;
  cancelCountdown();
  renderControls();
  // Never cut the announcer off: the next ball waits for the previous phrase to finish.
  await speech.whenIdle();
  const number = await engine.beginDraw();
  if (number == null) {
    busy = false;
    renderControls();
    if (engine.lastError) toast(engine.lastError);
    return;
  }
  save();
  renderControls();
  hideCaption();
  const fast = !animationsOn();
  audio.play('spin', { volume: 0.7 });
  setTimeout(() => audio.play('clack', { volume: 0.5 }), 250);
  setTimeout(() => audio.play('exit'), fast ? 200 : 650);
  board.render(engine.drawn, engine.last, { hideLast: true });
  renderRecent(true);
  await gameDrum.extract(number, { fast });
  const phrase = announcer.phraseFor(number);
  // The ball reaches the phones at the same moment it is presented on the TV.
  engine.finishDraw(phrase);
  save();
  audio.play('reveal');
  announce(`Ha salido el ${number}${phrase ? `, ${phrase}` : ''}`);
  const spoken = speech.speak(number, { phrase, onPhrase: () => showCaption(phrase) })
    .then(() => (settings.repeatCall ? speech.speak(number) : null));
  await board.flyTo(number, gameDrum.heroScreenRect(), { fast });
  busy = false;
  renderCounts();
  renderControls();
  await spoken;
  if (engine.isFinished && !engine.state.bingoGranted) {
    autoRunning = false;
    renderControls();
    toast('Se han extraído las 90 bolas. Fin de la partida.', 5000);
    speech.speakStatus('Se acabó la partida. Se han cantado las noventa bolas.');
    return;
  }
  if (engine.phase === PHASES.MOSTRANDO && autoRunning) scheduleNext();
  else if (settings.mode === 'auto' && !autoRunning && engine.phase === PHASES.MOSTRANDO) engine.pause();
}

/* ---------- Game lifecycle ---------- */

function startNewGame() {
  cancelCountdown();
  autoRunning = false;
  engine.start((engine.state.gameNumber || 0) + 1);
  save();
  syncDrum();
  renderGame();
  if (settings.mode === 'auto') engine.pause();
  renderControls();
}

function chooseMode() {
  const online = engine.remote && conn.available;
  const opt = (mode, ico, title, text, enabled = true) => `<button class="mode-opt" data-mode="${mode}" ${enabled ? '' : 'disabled'}>
      <span class="mode-ico">${ico}</span><b>${title}</b><span>${text}</span></button>`;
  return dialog.open({
    className: 'mode-dialog',
    html: `<header class="dlg-head"><div><h2>¿Con qué cartones vais a jugar?</h2></div>
      <button class="icon-btn" data-dlg="cancel" aria-label="Cerrar">${icon('close')}</button></header>
      <div class="modes">
        ${opt('physical', '<i class="mini-card"></i>', 'Cartones físicos', 'Jugar con papel.')}
        ${opt('digital', '<i class="mini-phone"></i>', 'Cartones digitales', 'Cada jugador entra con su móvil.', online)}
        ${opt('both', '<i class="mini-card"></i><i class="mini-phone"></i>', 'Ambos', 'Papel y móviles en la misma partida.', online)}
      </div>
    `,
    setup: (root, close) => {
      root.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => close(b.dataset.mode)));
      root.querySelector('[data-dlg="cancel"]').addEventListener('click', () => close(null));
    },
  });
}

async function startRemoteGame(cardMode) {
  const ensured = await conn.ensureRoom(cardMode);
  if (!ensured.ok) { toast('No se ha podido crear la sala en el servidor.'); return false; }
  const res = await conn.call('host:newGame', { cardMode });
  if (!res.ok) { toast(res.error || 'No se ha podido preparar la partida.'); return false; }
  applyRemote(res.state);
  cancelCountdown();
  autoRunning = false;
  $('#ball-caption').innerHTML = '';
  syncDrum();
  renderGame();
  if (settings.mode === 'auto' && engine.status === 'playing') engine.pause();
  renderControls();
  return true;
}

async function routeAfterNewGame() {
  if (inLobby()) { await showLobby(); return; }
  if (currentScreen !== 'game') await enterGame();
}

async function showLobby() {
  show('lobby');
  await lobby.show(engine.room);
  if (animationsOn()) gsap.from('.lobby-join > *, .lobby-players', { y: 24, opacity: 0, duration: 0.6, stagger: 0.06, ease: 'power3.out', clearProps: 'all' });
}

async function confirmNewGame() {
  const inProgress = engine.hasGame && !engine.isFinished && engine.drawn.length > 0;
  if (inProgress) {
    const ok = await dialog.confirm({
      title: '¿Empezar una partida nueva?',
      body: `La partida ${engine.state.gameNumber} lleva ${engine.drawn.length} bolas extraídas y se perderá.`,
      confirm: 'Empezar de nuevo', danger: true,
    });
    if (!ok) return;
  }
  const mode = await chooseMode();
  if (!mode) return;
  if (engine.remote) {
    if (await startRemoteGame(mode)) await routeAfterNewGame();
    return;
  }
  startNewGame();
  $('#ball-caption').innerHTML = '';
  if (currentScreen !== 'game') await enterGame();
}

async function confirmRestart() {
  if (!engine.drawn.length) return;
  const wasRunning = autoRunning;
  pauseAuto({ silent: true });
  const ok = await dialog.confirm({
    title: '¿Reiniciar la partida?',
    body: 'Se borrarán las bolas extraídas y los premios concedidos. Esta acción no se puede deshacer.',
    confirm: 'Reiniciar', danger: true,
  });
  if (!ok) { if (wasRunning) startAuto(); return; }
  if (engine.remote) {
    if (await startRemoteGame(engine.room?.settings.cardMode || 'physical')) await routeAfterNewGame();
    return;
  }
  startNewGame();
  $('#ball-caption').innerHTML = '';
}

async function goHome() {
  const wasRunning = autoRunning;
  pauseAuto({ silent: true });
  if (engine.drawn.length && !engine.isFinished) {
    const ok = await dialog.confirm({
      title: '¿Salir al inicio?',
      body: 'La partida queda guardada y podrás continuarla desde la pantalla de inicio.',
      confirm: 'Salir al inicio',
    });
    if (!ok) { if (wasRunning) startAuto(); return; }
  }
  speech.stop();
  show('home');
  if (animationsOn()) gsap.from('.home-copy > *, #home-drum', { y: 20, opacity: 0, duration: 0.5, stagger: 0.06, ease: 'power3.out' });
}

/* ---------- Prize checks ---------- */

function cardIndex() { return storage.read('cards:index', {}); }

async function openCheck(kind) {
  if (busy || !engine.drawn.length) return;
  if (kind === 'line' && engine.state.lineGranted) { toast('La línea ya se ha concedido en esta partida.'); return; }
  const wasRunning = autoRunning;
  cancelCountdown();
  autoRunning = false;
  if (!engine.beginCheck(kind)) return;
  renderControls();
  save();
  audio.play('click');
  const size = kind === 'line' ? 5 : 15;
  const title = kind === 'line' ? 'Comprobar línea' : 'Comprobar bingo';
  const result = await dialog.open({
    className: 'check-dialog',
    html: `
      <header class="dlg-head"><div><h2>${title}</h2></div>
        <button class="icon-btn" data-dlg="cancel" aria-label="Cerrar">${icon('close')}</button></header>
      <div class="tabs" role="tablist">
        <button role="tab" class="tab is-active" data-tab="card" aria-selected="true">Por número de cartón</button>
        <button role="tab" class="tab" data-tab="manual" aria-selected="false">Introducir los ${size} números</button>
      </div>
      <div class="tab-panel" data-panel="card">
        <form class="card-lookup" data-form="card">
          <label class="field grow"><span>Número de cartón</span><input name="cardId" autocomplete="off" placeholder="Ej. K7Q2MX" maxlength="8" autocapitalize="characters"></label>
          <button class="btn btn-ghost" type="submit">${icon('search')}<span>Buscar</span></button>
        </form>
        <div class="card-result" data-out="card"></div>
      </div>
      <div class="tab-panel" data-panel="manual" hidden>
        <form data-form="manual"><div class="num-inputs size-${size}">${Array.from({ length: size }, (_, i) => `<input type="text" inputmode="numeric" maxlength="2" aria-label="Número ${i + 1}" data-num>`).join('')}</div></form>
        <div class="manual-result" data-out="manual"></div>
      </div>
      <footer class="dlg-foot">
        <button class="btn btn-ghost" data-dlg="cancel">${icon('back')}<span>Volver a la partida</span></button>
        <span class="spacer"></span>
        <button class="btn btn-ghost" data-dlg="manual-ok" title="El organizador ha revisado el cartón">${icon('hand')}<span>Validar manualmente</span></button>
        <button class="btn btn-gold" data-act-check>${icon('check')}<span>Comprobar</span></button>
      </footer>`,
    setup: (root, close) => setupCheck(root, close, kind, size),
  });

  if (result?.granted && engine.remote) {
    // The server records the prize and the "prize" event drives the celebration on every screen.
    claimResume = wasRunning;
    await (kind === 'line' ? engine.grantLine(result.label) : engine.grantBingo(result.label));
    return;
  }
  if (result?.granted) {
    if (kind === 'line') {
      engine.grantLine();
      engine.pause();
      save();
      renderGame();
      audio.play('line');
      audio.play('applause', { volume: 0.6 });
      speech.speakStatus('¡Línea! Enhorabuena.');
      await celebrations.line({ cardLabel: result.label });
      if (wasRunning) startAuto();
      else if (settings.mode === 'auto') engine.pause();
      renderControls();
    } else {
      engine.grantBingo();
      save();
      renderGame();
      audio.play('bingo');
      audio.play('applause');
      speech.speakStatus('¡Bingo! Enhorabuena a los ganadores. La partida ha terminado.');
      const choice = await celebrations.bingo({ ...engine.state, drawn: engine.drawn, cardLabel: result.label });
      if (choice === 'new') startNewGame();
      renderGame();
    }
  } else {
    engine.cancelCheck();
    save();
    if (wasRunning) startAuto();
    else if (settings.mode === 'auto' && engine.phase === PHASES.MOSTRANDO) engine.pause();
    renderControls();
  }
}

function setupCheck(root, close, kind, size) {
  const drawnSet = () => new Set(engine.drawn);
  let verdict = null;
  const prize = kind === 'line' ? 'línea' : 'bingo';
  const checkBtn = root.querySelector('[data-act-check]');

  const setVerdict = (v, label) => {
    verdict = v ? { granted: true, label } : null;
    checkBtn.innerHTML = v ? `${icon('trophy')}<span>Conceder ${prize}</span>` : `${icon('check')}<span>Comprobar</span>`;
    checkBtn.classList.toggle('is-grant', !!v);
  };

  root.querySelectorAll('.tab').forEach((tab) => tab.addEventListener('click', () => {
    root.querySelectorAll('.tab').forEach((t) => { t.classList.toggle('is-active', t === tab); t.setAttribute('aria-selected', String(t === tab)); });
    root.querySelectorAll('.tab-panel').forEach((p) => { p.hidden = p.dataset.panel !== tab.dataset.tab; });
    setVerdict(false);
    root.querySelector(`[data-panel="${tab.dataset.tab}"] input`)?.focus();
  }));

  const cardForm = root.querySelector('[data-form="card"]');
  const runCard = () => {
    const id = cardForm.cardId.value.trim().toUpperCase().replace(/^Nº\s*/, '');
    const out = root.querySelector('[data-out="card"]');
    if (!id) { out.innerHTML = '<p class="verdict bad">Escribe el número impreso en el cartón.</p>'; return; }
    const stored = cardIndex()[id];
    if (!stored) { out.innerHTML = `<p class="verdict bad">${icon('alert')}No hay ningún cartón guardado con el número ${id}. Usa la pestaña de números.</p>`; setVerdict(false); return; }
    const card = { id, ...stored };
    const res = engine.validateCard(card, kind);
    out.innerHTML = `${cardMarkup(card, { marked: drawnSet() })}
      <p class="verdict ${res.valid ? 'ok' : 'bad'}">${res.valid
        ? `${icon('check')}¡Correcto! ${kind === 'line' ? `Línea completa en la fila ${res.row}.` : 'Han salido los 15 números.'}`
        : `${icon('alert')}No es ${prize}. ${kind === 'line' ? `A la mejor fila le faltan` : 'Faltan'}: ${res.missing.map((n) => `<b>${n}</b>`).join(' ')}`}</p>`;
    setVerdict(res.valid, `Cartón Nº ${id}`);
  };
  cardForm.addEventListener('submit', (e) => { e.preventDefault(); runCard(); });

  const inputs = [...root.querySelectorAll('[data-num]')];
  inputs.forEach((input, i) => {
    input.addEventListener('input', () => {
      input.value = input.value.replace(/\D/g, '').slice(0, 2);
      const n = Number(input.value);
      input.classList.toggle('is-drawn', !!n && engine.drawn.includes(n));
      input.classList.toggle('is-missing', input.value.length === 2 && !!n && !engine.drawn.includes(n));
      setVerdict(false);
      if (input.value.length === 2) inputs[i + 1]?.focus();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !input.value) inputs[i - 1]?.focus();
      if (e.key === 'Enter') { e.preventDefault(); runManual(); }
    });
  });
  const runManual = () => {
    const values = inputs.map((i) => i.value.trim()).filter(Boolean).map(Number);
    const out = root.querySelector('[data-out="manual"]');
    const res = engine.validateNumbers(values, size);
    let msg;
    if (!res.complete) msg = `Faltan casillas: introduce los ${size} números (llevas ${values.length}).`;
    else if (res.invalid.length) msg = `Números no válidos: ${res.invalid.join(', ')}. Deben estar entre 1 y 90.`;
    else if (res.duplicates.length) msg = `Hay números repetidos: ${[...new Set(res.duplicates)].join(', ')}.`;
    else if (res.missing.length) msg = `Todavía no han salido: ${res.missing.map((n) => `<b>${n}</b>`).join(' ')}`;
    out.innerHTML = res.valid
      ? `<p class="verdict ok">${icon('check')}¡Correcto! Los ${size} números han salido.</p>`
      : `<p class="verdict bad">${icon('alert')}${msg}</p>`;
    setVerdict(res.valid, null);
  };

  checkBtn.addEventListener('click', () => {
    if (verdict) { close(verdict); return; }
    const tab = root.querySelector('.tab.is-active').dataset.tab;
    if (tab === 'card') runCard(); else runManual();
  });
  root.querySelector('[data-dlg="manual-ok"]').addEventListener('click', () => close({ granted: true, label: 'Validado por el organizador' }));
  root.querySelectorAll('[data-dlg="cancel"]').forEach((b) => b.addEventListener('click', () => close(null)));
  setTimeout(() => cardForm.cardId.focus(), 50);
}

/* ---------- History ---------- */

async function openHistory() {
  if (dialog.isOpen) return;
  const wasRunning = autoRunning;
  pauseAuto({ silent: true });
  const order = engine.drawn.map((n, i) => `<li><small>${i + 1}</small>${cssBall(n)}</li>`).join('');
  await dialog.open({
    className: 'history-dialog',
    html: `<header class="dlg-head"><div><h2>Historial · ${engine.drawn.length} de 90</h2></div>
      <button class="icon-btn" data-dlg="cancel" aria-label="Cerrar">${icon('close')}</button></header>
      ${engine.drawn.length ? `<ol class="history-list">${order}</ol>` : '<p class="empty">Todavía no ha salido ninguna bola.</p>'}`,
    setup: (root, close) => root.querySelector('[data-dlg="cancel"]').addEventListener('click', () => close()),
  });
  if (wasRunning) startAuto();
}

/* ---------- Settings ---------- */

async function confirmAdultAnnouncer(previous) {
  const ok = await dialog.confirm({
    title: '¿Activar el locutor picante?',
    body: 'Este modo usa expresiones subidas de tono, con dobles sentidos y palabrotas, pensadas solo para adultos. Las frases también aparecen en la televisión y en los móviles de los jugadores.',
    confirm: 'Activar +18', cancel: 'Mejor no', danger: true,
  });
  if (!ok) {
    settings.announcer = previous;
    saveSettings();
    settingsPanel.sync();
    return;
  }
  announcer.picks = {};
  toast('Locutor picante activado.');
}

const settingsPanel = new SettingsPanel(settings, speech, {
  onChange(key, previous) {
    saveSettings();
    if (key === 'announcer') {
      announcer.picks = {};
      if (settings.announcer === 'picante') confirmAdultAnnouncer(previous);
    }
    if (key === 'theme') document.documentElement.dataset.theme = settings.theme;
    if (key === 'animations') document.documentElement.classList.toggle('no-anim', !settings.animations);
    if (key === 'quality') { homeDrum?.setQuality(settings.quality); gameDrum?.setQuality(settings.quality); }
    if (key === 'mode') {
      const target = settings.mode;
      settings.mode = target === 'auto' ? 'manual' : 'auto';
      setMode(target);
    }
    if (key === 'autoInterval' && countdown) scheduleNext();
    renderControls();
  },
  onOpen() { pauseAuto({ silent: true }); },
});
document.documentElement.dataset.theme = settings.theme;
document.documentElement.classList.toggle('no-anim', !settings.animations);

/* ---------- Fullscreen ---------- */

function toggleFullscreen() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => toast('Este navegador no permite pantalla completa.'));
  else document.exitFullscreen?.();
}
document.addEventListener('fullscreenchange', () => {
  document.querySelectorAll('[data-act="fullscreen"]').forEach((b) => { b.innerHTML = icon(document.fullscreenElement ? 'minimize' : 'maximize'); });
});

/* ---------- Events ---------- */

const actions = {
  new: () => confirmNewGame(),
  continue: () => (inLobby() ? showLobby() : enterGame()),
  cards: () => {
    if (!cardsView) cardsView = new CardsView(screens.cards, storage, { onBack: () => show('home') });
    show('cards');
  },
  settings: () => settingsPanel.open(),
  fullscreen: toggleFullscreen,
  home: goHome,
  draw: () => {
    if (settings.mode === 'auto' && autoRunning) pauseAuto();
    else draw();
  },
  'toggle-auto': () => setMode(settings.mode === 'auto' ? 'manual' : 'auto'),
  'toggle-mode': () => setMode(settings.mode === 'auto' ? 'manual' : 'auto'),
  pause: togglePause,
  mute: () => {
    settings.muted = !settings.muted;
    if (settings.muted) speech.stop();
    saveSettings();
    renderControls();
    toast(settings.muted ? 'Sonido y locución silenciados.' : 'Sonido activado.');
  },
  line: () => openCheck('line'),
  bingo: () => openCheck('bingo'),
  history: openHistory,
  repeat: () => {
    if (!engine.last) return;
    const phrase = announcer.phraseFor(engine.last);
    speech.speak(engine.last, { phrase, onPhrase: () => showCaption(phrase) });
    announce(`El último número es el ${engine.last}`);
  },
  phrases: async () => {
    settingsPanel.close();
    await openPhraseEditor(dialog, announcer, { toast });
  },
  'test-voice': async () => {
    if (!speech.supported) {
      toast('Este navegador no dispone de síntesis de voz.');
      return;
    }
    if (settings.muted || settings.speechVolume === 0) {
      toast('Desactiva el silencio y sube el volumen de voz para probarla.');
      return;
    }
    const ok = await speech.testVoice();
    toast(ok ? 'Voz probada. Si no la oyes, revisa el silencio del iPhone.' : 'No se ha podido reproducir la voz.');
  },
  room: () => openRoomDialog(),
  restart: confirmRestart,
};

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn || btn.disabled) return;
  const fn = actions[btn.dataset.act];
  if (fn) { audio.play('click', { volume: 0.4 }); fn(); }
});

document.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  const tag = e.target.tagName;
  const typing = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || e.target.isContentEditable;
  if (e.key === 'Escape') {
    if (settingsPanel.isOpen) settingsPanel.close();
    return;
  }
  if (typing || dialog.isOpen || settingsPanel.isOpen || !$('#celebration').hidden || !$('#claim-overlay').hidden) return;
  const key = e.key.toLowerCase();
  if (key === 'f') { toggleFullscreen(); return; }
  if (key === 'm') { actions.mute(); return; }
  if (currentScreen !== 'game') return;
  const map = { ' ': 'draw', a: 'toggle-auto', l: 'line', b: 'bingo', r: 'repeat', h: 'history' };
  const act = map[key];
  if (!act) return;
  e.preventDefault();
  if ((act === 'line' || act === 'bingo') && document.querySelector(`#${act}-btn`).disabled) return;
  actions[act]();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && autoRunning) {
    pauseAuto({ silent: true });
    toast('Extracción automática en pausa mientras la pestaña estaba oculta.', 5000);
  }
});

speech.onVoices(() => settingsPanel.refreshVoices());
setTimeout(() => {
  if (speech.supported && settings.speech && !speech.hasSpanishVoice) {
    toast('No se ha encontrado una voz en español en este dispositivo. Puedes seguir jugando; la locución usará la voz disponible.', 6500);
  } else if (!speech.supported && settings.speech) {
    toast('Este navegador no permite la locución de números. El juego funciona igualmente.', 6000);
  }
}, 2500);

/* ---------- Multiplayer (server is the source of truth) ---------- */

function fresh(e) {
  if (!e || seenEvents.has(e.id)) return false;
  seenEvents.add(e.id);
  if (seenEvents.size > 500) seenEvents.delete(seenEvents.values().next().value);
  return true;
}

function applyRemote(view) {
  if (!engine.remote || !view) return;
  engine.apply(view);
  if (currentScreen === 'lobby') lobby.update(view);
  renderRoomChip();
  if (currentScreen === 'game' && !busy) { renderCounts(); renderControls(); }
  if (currentScreen === 'home') updateHome();
}

function claimOverlay(html) {
  const el = $('#claim-overlay');
  el.innerHTML = `<div class="claim-card">${html}</div>`;
  el.hidden = false;
  document.querySelectorAll('.screen').forEach((s) => { s.inert = true; });
  if (animationsOn()) {
    gsap.fromTo(el, { opacity: 0 }, { opacity: 1, duration: 0.25 });
    gsap.fromTo(el.querySelector('.claim-avatar'), { scale: 0, rotation: -30 }, { scale: 1, rotation: 0, duration: 0.7, ease: 'back.out(2)' });
    gsap.fromTo(el.querySelectorAll('.claim-title, .claim-sub, .btn, .claim-dots'), { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, stagger: 0.1, delay: 0.15, ease: 'power3.out' });
  }
  el.querySelector('.btn')?.focus();
  return el;
}

function closeClaimOverlay() {
  const el = $('#claim-overlay');
  el.hidden = true;
  el.innerHTML = '';
  if ($('#celebration').hidden && !dialog.isOpen) document.querySelectorAll('.screen').forEach((s) => { s.inert = false; });
}

function onRemoteClaim(c) {
  if (!fresh(c)) return;
  if (claimResume === null) claimResume = autoRunning;
  pauseAuto({ silent: true });
  cancelCountdown();
  const prize = c.kind === 'line' ? 'línea' : 'bingo';
  audio.play('click');
  if (c.valid) {
    claimOverlay(`<span class="claim-avatar">${avatarSvg(c.avatar)}</span>
      <h2 class="claim-title">${esc(c.name)} canta <em>¡${prize.toUpperCase()}!</em></h2>
      <p class="claim-sub">Comprobando el cartón…</p><div class="claim-dots"><i></i><i></i><i></i></div>`);
    announce(`${c.name} canta ${prize}. Comprobando.`);
    return;
  }
  if (!$('#claim-overlay').hidden && $('#claim-overlay .claim-dots')) return;
  const el = claimOverlay(`<span class="claim-avatar">${avatarSvg(c.avatar)}</span>
    <h2 class="claim-title">${esc(c.name)} ha cantado ${prize}…</h2>
    <p class="claim-sub bad">¡Pero todavía le falta algún número!</p>
    <button class="btn btn-gold" data-continue>${icon('play')}<span>Continuar partida</span></button>`);
  announce(`${c.name} ha cantado ${prize}, pero todavía le falta algún número.`);
  el.querySelector('[data-continue]').addEventListener('click', async () => {
    closeClaimOverlay();
    await engine.continue();
    resumeAfterClaim();
  });
}

function resumeAfterClaim() {
  const resume = claimResume;
  claimResume = null;
  if (resume) startAuto();
  renderControls();
}

async function onRemotePrize(p) {
  if (!fresh(p)) return;
  closeClaimOverlay();
  pauseAuto({ silent: true });
  const people = p.winners.filter((w) => !w.physical);
  const opts = people.length ? { winners: p.winners } : { cardLabel: p.winners[0]?.name };
  if (p.kind === 'line') {
    audio.play('line');
    audio.play('applause', { volume: 0.6 });
    speech.speakStatus('¡Línea! Enhorabuena.');
    renderGame();
    await celebrations.line({ ...opts, drawn: engine.drawn });
    await engine.continue();
    resumeAfterClaim();
    return;
  }
  claimResume = null;
  audio.play('bingo');
  audio.play('applause');
  speech.speakStatus('¡Bingo! Enhorabuena a los ganadores. La partida ha terminado.');
  renderGame();
  const choice = await celebrations.bingo({ ...opts, drawn: engine.drawn, startedAt: p.stats.startedAt, finishedAt: p.stats.finishedAt, gameNumber: p.stats.gameNumber });
  if (choice === 'new' && await startRemoteGame(engine.room?.settings.cardMode || 'physical')) await routeAfterNewGame();
  renderGame();
}

async function openRoomDialog() {
  const room = engine.room;
  if (!room) return;
  const net = await conn.network();
  const publicUrl = net.publicOrigin ? `${net.publicOrigin}/join/${room.code}` : null;
  const saved = storage.read('host:ip', null);
  const ip = net.addresses.find((a) => a.address === saved)?.address || net.addresses[0]?.address;
  const url = publicUrl || (ip ? `http://${ip}:${net.port}/join/${room.code}` : null);
  const qr = url ? await (await fetch(`/api/qr?text=${encodeURIComponent(url)}`)).text() : '';
  const wasRunning = autoRunning;
  pauseAuto({ silent: true });
  await dialog.open({
    className: 'room-dialog',
    html: `<header class="dlg-head"><div><h2>Sala ${room.code}</h2></div>
      <button class="icon-btn" data-dlg="cancel" aria-label="Cerrar">${icon('close')}</button></header>
      <div><div class="qr-card"><div class="qr">${qr}</div></div><p class="room-code">${room.code}</p><p class="join-url">${url ? url.replace('http://', '') : 'Sin red local'}</p></div>
      <ul class="roster">${room.players.map((p) => `<li class="${p.connected ? '' : 'offline'}"><span class="r-avatar">${avatarSvg(p.avatar)}</span><span class="r-name">${esc(p.name)}</span>
        <span class="r-meta"><i class="${p.connected ? 'on' : 'off'}"></i>${p.cards} ${p.cards === 1 ? 'cartón' : 'cartones'}</span>
        <button class="r-kick" data-kick="${p.id}" aria-label="Expulsar a ${esc(p.name)}">${icon('close', 16)}</button></li>`).join('') || '<li class="roster-empty">Todavía no hay jugadores.</li>'}</ul>`,
    setup: (root, close) => {
      root.querySelector('[data-dlg="cancel"]').addEventListener('click', () => close());
      root.querySelectorAll('[data-kick]').forEach((b) => b.addEventListener('click', async () => {
        if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.classList.add('armed'); return; }
        await conn.call('host:kick', { playerId: b.dataset.kick });
        b.closest('li').remove();
      }));
    },
  });
  if (wasRunning) startAuto();
}

async function connectServer() {
  if (!(await conn.probe())) return false;
  engine = new RemoteGame(conn);
  conn.on('state', applyRemote);
  conn.on('claim', onRemoteClaim);
  conn.on('prize', onRemotePrize);
  conn.on('player:joined', (p) => {
    if (!fresh(p)) return;
    if (currentScreen === 'lobby') lobby.welcome(p);
    else toast(`${p.name} se ha unido a la partida.`);
  });
  conn.on('connection', (on) => {
    document.body.classList.toggle('server-offline', !on);
    if (!on) toast('Se ha perdido la conexión con el servidor. Reintentando…', 4000);
  });
  await Promise.race([conn.connect(), new Promise((r) => setTimeout(r, 2500))]);
  // Give the resume round-trip a moment so the home screen knows about an ongoing game.
  if (conn.session) await new Promise((r) => { const t = setTimeout(r, 1200); conn.on('state', () => { clearTimeout(t); r(); }); });
  return true;
}

lobby = new Lobby($('#lobby'), conn, storage, {
  onBack: () => show('home'),
  onStart: async () => {
    const res = await conn.call('host:start');
    if (!res.ok) { toast(res.error || 'No se ha podido comenzar.'); return; }
    applyRemote(res.state);
    syncDrum();
    if (settings.mode === 'auto') engine.pause();
    await enterGame();
  },
});

/* ---------- Boot ---------- */

window.__bingo = { get engine() { return engine; }, settings, conn, announcer, debug: () => ({ busy, autoRunning, currentScreen, canDraw: engine.canDraw(), status: engine.status }) };
await connectServer();
if (engine.hasGame && settings.mode === 'auto' && !engine.isFinished && engine.phase !== PHASES.PAUSADO && engine.drawn.length) engine.pause();
show('home');
if (animationsOn()) {
  gsap.timeline()
    .from('.home-top', { y: -30, opacity: 0, duration: 0.6, ease: 'power3.out' }, 0)
    .from('.logo-word > span', { y: 90, opacity: 0, rotationX: -80, duration: 0.9, stagger: 0.07, ease: 'back.out(1.8)' }, 0.1)
    .from('.logo-ball', { scale: 0, rotation: -200, duration: 0.9, ease: 'back.out(2)' }, 0.5)
    .from('.tagline, .home-actions > *, .home-links', { y: 24, opacity: 0, duration: 0.6, stagger: 0.08, ease: 'power3.out', clearProps: 'all' }, 0.6)
    .from('#home-drum', { opacity: 0, scale: 0.9, duration: 1.1, ease: 'power3.out' }, 0.2);
}

