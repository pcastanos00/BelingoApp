import { gsap } from 'gsap';
import { ballColor, needsUnderline } from '../utils/colors.js';

/** CSS-only drum used when WebGL is not available. Same public API as BingoDrum. */
export class FallbackDrum {
  constructor(container, { hero = true } = {}) {
    this.container = container;
    this.withHero = hero;
    container.classList.add('is-fallback');
    container.insertAdjacentHTML('beforeend', `
      <div class="fb-drum" aria-hidden="true">
        <div class="fb-cage"><div class="fb-balls"></div><i class="fb-ring r1"></i><i class="fb-ring r2"></i></div>
        <div class="fb-stand"></div>
      </div>
      ${hero ? '<div class="fb-hero ball-css hidden" aria-hidden="true"><span></span></div>' : ''}`);
    this.cage = container.querySelector('.fb-cage');
    this.ballsEl = container.querySelector('.fb-balls');
    this.heroEl = container.querySelector('.fb-hero');
    this.ready = Promise.resolve();
  }

  setNumbers(numbers) {
    const shown = numbers.slice(0, 40);
    this.ballsEl.innerHTML = shown.map((n, i) => {
      const a = (i * 137.5) * (Math.PI / 180);
      const rr = 18 + (i % 5) * 7;
      return `<i style="--c:${ballColor(n)};left:${50 + Math.cos(a) * rr}%;top:${58 + Math.sin(a) * rr * 0.6}%"></i>`;
    }).join('');
  }

  paint(number) {
    if (!this.heroEl) return;
    this.heroEl.style.setProperty('--ball-color', ballColor(number));
    const span = this.heroEl.querySelector('span');
    span.textContent = number;
    span.classList.toggle('underline', needsUnderline(number));
  }

  showHero(number) {
    if (!this.heroEl) return;
    this.heroEl.classList.toggle('hidden', number == null);
    if (number != null) this.paint(number);
  }

  async extract(number, { fast = false } = {}) {
    const k = fast ? 0.35 : 1;
    await gsap.fromTo(this.cage, { rotation: 0 }, { rotation: 720, duration: 0.9 * k, ease: 'power2.inOut' });
    if (!this.heroEl) return;
    this.paint(number);
    this.heroEl.classList.remove('hidden');
    await gsap.fromTo(this.heroEl, { scale: 0.15, x: -120, y: -80, rotation: -270 }, { scale: 1, x: 0, y: 0, rotation: 0, duration: 0.9 * k, ease: 'back.out(1.5)' });
  }

  heroScreenRect() {
    if (!this.heroEl || this.heroEl.classList.contains('hidden')) return null;
    const r = this.heroEl.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 };
  }

  setActive() {}
  setQuality() {}
  dispose() { this.container.innerHTML = ''; }
}
