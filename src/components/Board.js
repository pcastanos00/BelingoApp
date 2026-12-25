import { gsap } from 'gsap';
import { ballColor, needsUnderline } from '../utils/colors.js';

export function cssBall(n, cls = '') {
  return `<span class="ball-css ${cls}" style="--ball-color:${ballColor(n)}"><span class="${needsUnderline(n) ? 'underline' : ''}">${n}</span></span>`;
}

export class Board {
  constructor(root) {
    this.root = root;
    this.tiles = new Map();
    const frag = document.createDocumentFragment();
    for (let n = 1; n <= 90; n++) {
      const tile = document.createElement('li');
      tile.className = 'tile';
      tile.style.setProperty('--ball-color', ballColor(n));
      tile.innerHTML = `<span class="tile-num ${needsUnderline(n) ? 'underline' : ''}">${n}</span>`;
      tile.setAttribute('aria-label', `${n}, pendiente`);
      this.tiles.set(n, tile);
      frag.appendChild(tile);
    }
    root.appendChild(frag);
  }

  render(drawn, last, { hideLast = false } = {}) {
    const set = new Set(drawn);
    for (const [n, tile] of this.tiles) {
      const isDrawn = set.has(n) && !(hideLast && n === last);
      tile.classList.toggle('drawn', isDrawn);
      tile.classList.toggle('last', isDrawn && n === last);
      tile.setAttribute('aria-label', `${n}, ${isDrawn ? 'extraído' : 'pendiente'}`);
    }
  }

  /** Flies a small ball from the presented ball to its tile, then lights the tile. */
  async flyTo(number, from, { fast = false } = {}) {
    const tile = this.tiles.get(number);
    if (!tile) return;
    const to = tile.getBoundingClientRect();
    this.tiles.forEach((t) => t.classList.remove('last'));
    if (from && !fast) {
      const fly = document.createElement('div');
      fly.innerHTML = cssBall(number, 'fly-ball');
      const el = fly.firstElementChild;
      document.body.appendChild(el);
      const size = to.width;
      el.style.setProperty('--size', `${size}px`);
      gsap.set(el, { x: from.x - size / 2, y: from.y - size / 2, scale: (from.r * 2) / size, opacity: 0.95 });
      await gsap.to(el, {
        x: to.left, y: to.top, scale: 1, duration: 0.6, ease: 'power3.inOut',
      });
      el.remove();
    }
    tile.classList.add('drawn', 'last');
    tile.setAttribute('aria-label', `${number}, extraído`);
    gsap.fromTo(tile, { scale: 1.45 }, { scale: 1, duration: 0.7, ease: 'elastic.out(1, 0.45)', clearProps: 'transform' });
  }

  intro() {
    gsap.fromTo([...this.tiles.values()], { opacity: 0, scale: 0.6 }, {
      opacity: 1, scale: 1, duration: 0.45, ease: 'back.out(2)', stagger: { each: 0.006, grid: [9, 10], from: 'start' }, clearProps: 'opacity,transform',
    });
  }
}
