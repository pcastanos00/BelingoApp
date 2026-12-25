import { gsap } from 'gsap';
import confetti from 'canvas-confetti';
import { cssBall } from './Board.js';
import { icon } from '../utils/icons.js';
import { avatarSvg } from '../shared/avatars.js';
import { needsUnderline } from '../utils/colors.js';

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const joinNames = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names.at(-1)}` : names[0] || '');

function formatDuration(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h} h ${m} min` : `${m} min ${String(s).padStart(2, '0')} s`;
}

export class Celebrations {
  constructor(root, { reducedMotion }) {
    this.root = root;
    this.reducedMotion = reducedMotion;
    this.confettiCanvas = document.createElement('canvas');
    this.confettiCanvas.className = 'confetti-canvas';
    document.body.appendChild(this.confettiCanvas);
    this.fire = confetti.create(this.confettiCanvas, { resize: true, useWorker: true });
  }

  word(text) {
    return [...text].map((c, i) => `<span class="celebrate-letter" style="--i:${i}">${c}</span>`).join('');
  }

  open(html, cls) {
    this.root.className = `celebration ${cls}`;
    this.root.innerHTML = `<div class="celebrate-rays" aria-hidden="true"></div>${html}`;
    this.root.hidden = false;
    document.querySelectorAll('.screen').forEach((el) => { el.inert = true; });
  }

  close() {
    gsap.killTweensOf(this.root.querySelectorAll('*'));
    this.root.hidden = true;
    this.root.innerHTML = '';
    document.querySelectorAll('.screen').forEach((el) => { el.inert = false; });
    this.fire.reset();
  }

  sparkles(count) {
    const host = document.createElement('div');
    host.className = 'sparkles';
    host.innerHTML = Array.from({ length: count }, () => '<i></i>').join('');
    this.root.appendChild(host);
    host.querySelectorAll('i').forEach((s) => {
      gsap.set(s, { left: `${Math.random() * 100}%`, top: `${Math.random() * 100}%`, scale: 0 });
      gsap.to(s, { scale: 0.4 + Math.random(), rotation: 90, duration: 0.5, repeat: 3, yoyo: true, delay: Math.random() * 1.6, ease: 'sine.inOut' });
    });
  }

  winCard(w, drawn) {
    if (!w.grid) return '';
    const cells = [];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 9; c++) {
        const n = w.grid[r][c];
        if (n == null) { cells.push('<div class="cell empty"></div>'); continue; }
        const cls = [w.row === r ? 'row-win' : '', drawn.has(n) ? 'drawn-mark' : ''].join(' ');
        cells.push(`<div class="cell ${cls}"><span class="${needsUnderline(n) ? 'underline' : ''}">${n}</span></div>`);
      }
    }
    return `<div class="win-card"><article class="bingo-card"><header><strong>BELINGO</strong><span>${esc(w.name)}</span><span class="card-id">Nº ${esc(w.cardId || '')}</span></header><div class="card-grid">${cells.join('')}</div></article></div>`;
  }

  winnersHtml(winners, drawn) {
    if (!winners?.length) return '';
    const people = winners.filter((w) => !w.physical);
    return `
      ${people.length ? `<div class="winners">${people.map((w) => `<div class="winner"><span class="winner-avatar">${avatarSvg(w.avatar)}</span><span class="winner-name">${esc(w.name)}</span></div>`).join('')}</div>` : ''}
      <div class="winners-cards">${winners.map((w) => this.winCard(w, drawn)).join('')}</div>`;
  }

  line({ cardLabel, winners, drawn = [] } = {}) {
    return new Promise((resolve) => {
      this.open(`
        <div class="celebrate-stack" role="status">
          <h2 class="celebrate-title line-title">${this.word('¡LÍNEA!')}</h2>
          ${winners?.length ? `<p class="celebrate-sub">${esc(joinNames(winners.map((w) => w.name)))} ${winners.length > 1 ? 'han cantado línea' : 'ha cantado línea'}</p>` : cardLabel ? `<p class="celebrate-sub">${cardLabel}</p>` : ''}
          ${this.winnersHtml(winners, new Set(drawn))}
          <button class="btn btn-gold" data-celebrate="continue">${icon('play')}<span>Continuar partida</span></button>
        </div>`, 'is-line');
      const letters = this.root.querySelectorAll('.celebrate-letter');
      if (!this.reducedMotion()) {
        gsap.fromTo(letters, { y: 140, opacity: 0, scale: 0.4, rotation: -12 }, { y: 0, opacity: 1, scale: 1, rotation: 0, duration: 0.8, ease: 'back.out(2.2)', stagger: 0.06 });
        gsap.fromTo(this.root.querySelector('.celebrate-rays'), { opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1, duration: 1.2, ease: 'power2.out' });
        this.sparkles(26);
        const gold = ['#FFCA45', '#FFE08A', '#F7F9FC'];
        this.fire({ particleCount: 90, spread: 70, startVelocity: 48, origin: { x: 0.5, y: 0.62 }, colors: gold, scalar: 1.1 });
        setTimeout(() => this.fire({ particleCount: 50, spread: 110, origin: { x: 0.5, y: 0.5 }, colors: gold }), 350);
      }
      const btn = this.root.querySelector('[data-celebrate="continue"]');
      btn.focus();
      btn.addEventListener('click', () => { this.close(); resolve(); }, { once: true });
    });
  }

  bingo({ drawn, startedAt, finishedAt, gameNumber, cardLabel, winners }) {
    return new Promise((resolve) => {
      const last = drawn.slice(-12);
      this.open(`
        <div class="ball-rain left" aria-hidden="true"></div><div class="ball-rain right" aria-hidden="true"></div>
        <div class="celebrate-stack" role="status">
          <h2 class="celebrate-title bingo-title">${this.word('¡BINGO!')}</h2>
          ${winners?.length ? `<p class="celebrate-sub">${esc(joinNames(winners.map((w) => w.name)))} ${winners.length > 1 ? 'se reparten el premio' : 'se lleva el premio'}</p>` : cardLabel ? `<p class="celebrate-sub">${cardLabel}</p>` : ''}
          ${this.winnersHtml(winners, new Set(drawn))}
          <div class="results">
            <div><strong>${drawn.length}</strong><span>bolas extraídas</span></div>
            <div><strong>${formatDuration((finishedAt || Date.now()) - startedAt)}</strong><span>duración</span></div>
          </div>
          <div class="results-balls">${last.map((n) => cssBall(n)).join('')}</div>
          <div class="celebrate-actions">
            <button class="btn btn-ghost" data-celebrate="close">${icon('grid')}<span>Ver tablero</span></button>
            <button class="btn btn-gold" data-celebrate="new">${icon('plus')}<span>Nueva partida</span></button>
          </div>
        </div>`, 'is-bingo');
      const letters = this.root.querySelectorAll('.celebrate-letter');
      const stack = this.root.querySelector('.celebrate-stack');
      if (!this.reducedMotion()) {
        const tl = gsap.timeline();
        tl.fromTo(this.root.querySelector('.celebrate-rays'), { opacity: 0, scale: 0.4, rotation: -30 }, { opacity: 1, scale: 1, rotation: 0, duration: 1.4, ease: 'power3.out' }, 0)
          .fromTo(letters, { y: -260, opacity: 0, scale: 1.6, rotation: () => gsap.utils.random(-40, 40) }, { y: 0, opacity: 1, scale: 1, rotation: 0, duration: 1, ease: 'bounce.out', stagger: 0.11 }, 0.1)
          .to(letters, { y: -18, duration: 0.35, ease: 'power1.out', yoyo: true, repeat: 1, stagger: 0.07 }, 1.4)
          .fromTo(stack.querySelectorAll('.results, .results-balls, .celebrate-actions, .celebrate-sub, .winners, .winners-cards'), { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6, stagger: 0.12, ease: 'power3.out' }, 1.5)
          .fromTo(stack.querySelectorAll('.results-balls .ball-css'), { scale: 0 }, { scale: 1, duration: 0.4, stagger: 0.04, ease: 'back.out(3)' }, 1.7);
        this.sparkles(60);
        this.rain();
        const colors = ['#FFCA45', '#2F7BFF', '#EF4444', '#1FBF8F', '#FF8A2A', '#8B5CF6', '#14C3C9', '#F0609E'];
        const end = Date.now() + 4200;
        const frame = () => {
          this.fire({ particleCount: 7, angle: 60, spread: 60, origin: { x: 0, y: 0.75 }, colors, startVelocity: 62 });
          this.fire({ particleCount: 7, angle: 120, spread: 60, origin: { x: 1, y: 0.75 }, colors, startVelocity: 62 });
          if (Date.now() < end && !this.root.hidden) requestAnimationFrame(frame);
        };
        frame();
        setTimeout(() => this.fire({ particleCount: 220, spread: 140, startVelocity: 55, origin: { y: 0.45 }, colors, scalar: 1.2 }), 900);
      }
      this.root.querySelector('[data-celebrate="new"]').focus();
      this.root.querySelectorAll('[data-celebrate]').forEach((b) => b.addEventListener('click', () => {
        this.close();
        resolve(b.dataset.celebrate);
      }, { once: true }));
    });
  }

  rain() {
    for (const side of this.root.querySelectorAll('.ball-rain')) {
      for (let i = 0; i < 14; i++) {
        const n = 1 + Math.floor(Math.random() * 90);
        const wrap = document.createElement('div');
        wrap.innerHTML = cssBall(n, 'rain-ball');
        const ball = wrap.firstElementChild;
        side.appendChild(ball);
        const size = 44 + Math.random() * 46;
        ball.style.setProperty('--size', `${size}px`);
        gsap.set(ball, { left: `${Math.random() * 70}%`, y: -160, rotation: Math.random() * 360 });
        gsap.to(ball, { y: window.innerHeight + 160, rotation: '+=540', duration: 2.4 + Math.random() * 1.8, delay: Math.random() * 3.5, ease: 'power1.in', repeat: 1 });
      }
    }
  }
}
