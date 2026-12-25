import { gsap } from 'gsap';
import { generateCard, generateSeries } from '../core/CardGenerator.js';
import { icon } from '../utils/icons.js';
import { needsUnderline } from '../utils/colors.js';
import { LAYOUTS, PAGE, sheetSlots, paginate, seriesLabel, downloadPdf } from '../services/PrintService.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const PRESETS = [6, 12, 24, 36, 60, 120];
const DEFAULT_PREFS = { count: 12, series: false, perPage: 4, title: 'BELINGO', cutLines: true };

/** Compact card used inside dialogs (prize checks). */
export function cardMarkup(card, { marked = new Set(), compact = false } = {}) {
  const cells = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 9; c++) {
      const n = card.grid[r][c];
      if (n == null) cells.push('<div class="cell empty"></div>');
      else cells.push(`<div class="cell ${marked.has(n) ? 'marked' : ''}"><span class="${needsUnderline(n) ? 'underline' : ''}">${n}</span></div>`);
    }
  }
  const series = card.series ? `<span>Serie ${card.series} · ${card.seriesIndex}/6</span>` : '<span>Belingo 90</span>';
  return `<article class="bingo-card ${compact ? 'compact' : ''}">
    <header><strong>BELINGO</strong>${series}<span class="card-id">Nº ${card.id}</span></header>
    <div class="card-grid">${cells.join('')}</div>
  </article>`;
}

function sheetCard(card, slot, perPage, title) {
  const L = LAYOUTS[perPage];
  const cells = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 9; c++) {
      const n = card.grid[r][c];
      cells.push(n == null ? '<i class="pc-cell empty"></i>'
        : `<i class="pc-cell"><span class="${needsUnderline(n) ? 'underline' : ''}">${n}</span></i>`);
    }
  }
  const pos = `left:calc(var(--mm)*${slot.x});top:calc(var(--mm)*${slot.y});width:calc(var(--mm)*${slot.w});height:calc(var(--mm)*${slot.h});`
    + `--hd:${L.header};--num:${L.num};--tt:${L.title};--meta:${L.meta}`;
  return `<article class="pc" style="${pos}" data-id="${card.id}">
    <header><b>${esc(title)}</b><span>${esc(seriesLabel(card))}</span><em>Nº ${card.id}</em></header>
    <div class="pc-grid">${cells.join('')}</div>
  </article>`;
}

function sheetHtml(page, index, total, prefs, totalCards) {
  const slots = sheetSlots(prefs.perPage);
  const cuts = prefs.cutLines
    ? slots.slice(1).map((s) => `<span class="cut-line" style="top:calc(var(--mm)*${s.slotTop})"><i>✂</i></span>`).join('') : '';
  return `<div class="sheet-wrap">
    <p class="sheet-label">Hoja ${index + 1} de ${total}</p>
    <section class="a4" aria-label="Hoja ${index + 1} de ${total}">
      ${cuts}
      ${page.map((card, i) => sheetCard(card, slots[i], prefs.perPage, prefs.title)).join('')}
      <footer style="top:calc(var(--mm)*${PAGE.h - 8})">Hoja ${index + 1} de ${total} · ${totalCards} cartones</footer>
    </section>
  </div>`;
}

function layoutThumb(perPage) {
  return `<span class="thumb">${Array.from({ length: perPage }, () => '<i></i>').join('')}</span>`;
}

export class CardsView {
  constructor(root, storage, { onBack }) {
    this.root = root;
    this.storage = storage;
    this.prefs = { ...DEFAULT_PREFS, ...storage.read('cards:prefs', {}), perPage: storage.read('cards:prefs', {}).perPage || storage.read('cards:perPage', 4) };
    if (this.prefs.title === 'BINGO') this.prefs.title = 'BELINGO';
    this.cards = storage.read('cards:last', []);
    this.root.innerHTML = `
      <header class="cg-top">
        <button class="btn btn-ghost" data-cg="back">${icon('back')}<span>Volver</span></button>
        <h1 class="cg-title">Cartones para imprimir</h1>
      </header>
      <div class="cg-body">
        <aside class="cg-panel" aria-label="Opciones de los cartones">
          <div class="cg-steps">
            <section class="cg-step">
              <h2>Cantidad</h2>
              <div class="stepper-lg">
                <button type="button" class="icon-btn" data-cg="minus" aria-label="Menos cartones">−</button>
                <input id="cg-count" type="number" inputmode="numeric" min="1" max="120" aria-label="Número de cartones">
                <button type="button" class="icon-btn" data-cg="plus" aria-label="Más cartones">+</button>
              </div>
              <div class="chips" role="group" aria-label="Cantidades rápidas">
                ${PRESETS.map((n) => `<button type="button" class="chip" data-count="${n}">${n}</button>`).join('')}
              </div>
            </section>
            <section class="cg-step">
              <h2>Tipo</h2>
              <div class="choice-list" role="radiogroup" aria-label="Tipo de cartones">
                <label class="choice"><input type="radio" name="cg-type" value="single">
                  <span><strong>Sueltos</strong></span></label>
                <label class="choice"><input type="radio" name="cg-type" value="series">
                  <span><strong>Series de 6</strong><small>Cada 6 cartones llevan los 90 números, sin repetir.</small></span></label>
              </div>
            </section>
            <section class="cg-step">
              <h2>Tamaño</h2>
              <div class="layout-list" role="radiogroup" aria-label="Cartones por hoja">
                ${[2, 4, 6].map((n) => `<label class="layout" title="${LAYOUTS[n].hint}"><input type="radio" name="cg-per" value="${n}">${layoutThumb(n)}
                  <span><strong>${LAYOUTS[n].label}</strong><small>${n} por hoja</small></span></label>`).join('')}
              </div>
            </section>
            <section class="cg-step">
              <h2>Título</h2>
              <label class="cg-field"><span class="sr-only">Título del cartón</span>
                <input id="cg-title" maxlength="28" placeholder="BELINGO" autocomplete="off"></label>
              <label class="cg-switch"><span>Líneas de corte</span><input type="checkbox" id="cg-cut" role="switch"></label>
            </section>
          </div>
          <div class="cg-actions">
            <p class="cg-summary" id="cg-summary" aria-live="polite"></p>
            <button class="btn btn-gold btn-xl" data-cg="pdf">${icon('pdf', 22)}<span>Descargar PDF</span></button>
            <div class="cg-row">
              <button class="btn btn-ghost" data-cg="print">${icon('printer')}<span>Imprimir</span></button>
              <button class="btn btn-ghost" data-cg="shuffle">${icon('restart')}<span>Otros números</span></button>
            </div>
          </div>
        </aside>
        <main class="cg-preview" aria-label="Vista previa de impresión"><div class="sheets" id="cg-sheets"></div></main>
      </div>`;
    this.$ = (s) => root.querySelector(s);
    this.bind(onBack);
    if (!this.cards.length || this.cards.length !== this.prefs.count || !!this.cards[0]?.series !== this.prefs.series) {
      this.cards = this.adjust([], this.prefs.count);
      this.persistCards();
    }
    this.syncControls();
    this.render();
  }

  bind(onBack) {
    this.root.addEventListener('click', (e) => {
      const act = e.target.closest('[data-cg]')?.dataset.cg;
      const preset = e.target.closest('[data-count]')?.dataset.count;
      if (preset) this.setCount(Number(preset));
      if (act === 'back') onBack();
      if (act === 'minus') this.setCount(this.prefs.count - this.step());
      if (act === 'plus') this.setCount(this.prefs.count + this.step());
      if (act === 'print') this.print();
      if (act === 'pdf') this.pdf(e.target.closest('button'));
      if (act === 'shuffle') {
        this.cards = this.adjust([], this.prefs.count);
        this.persistCards();
        this.render({ animate: true });
      }
    });
    const count = this.$('#cg-count');
    count.addEventListener('change', () => this.setCount(Number(count.value)));
    count.addEventListener('keydown', (e) => { if (e.key === 'Enter') count.blur(); });
    this.root.addEventListener('change', (e) => {
      if (e.target.name === 'cg-type') {
        this.prefs.series = e.target.value === 'series';
        if (this.prefs.series) this.prefs.count = Math.min(120, Math.ceil(this.prefs.count / 6) * 6);
        this.cards = this.adjust([], this.prefs.count);
        this.persistCards();
        this.savePrefs();
        this.render({ animate: true });
      }
      if (e.target.name === 'cg-per') { this.prefs.perPage = Number(e.target.value); this.savePrefs(); this.render({ animate: true }); }
      if (e.target.id === 'cg-cut') { this.prefs.cutLines = e.target.checked; this.savePrefs(); this.render(); }
    });
    let t;
    this.$('#cg-title').addEventListener('input', (e) => {
      this.prefs.title = e.target.value.trim() || 'BELINGO';
      clearTimeout(t);
      t = setTimeout(() => { this.savePrefs(); this.render(); }, 120);
    });
  }

  step() { return this.prefs.series ? 6 : 1; }

  setCount(n) {
    const step = this.step();
    let count = Math.max(step, Math.min(120, Math.round(Number(n) || step)));
    if (this.prefs.series) count = Math.ceil(count / 6) * 6;
    const grew = count > this.prefs.count;
    this.prefs.count = count;
    this.cards = this.adjust(this.cards, count);
    this.persistCards();
    this.savePrefs();
    this.render({ animate: grew });
  }

  /** Keeps the cards already shown and only adds or removes the difference. */
  adjust(current, count) {
    const cards = current.slice(0, count);
    const seen = new Set(cards.map((c) => c.numbers.join(',')));
    const ids = new Set(cards.map((c) => c.id));
    const add = (card) => {
      const key = card.numbers.join(',');
      if (seen.has(key) || ids.has(card.id)) return;
      seen.add(key);
      ids.add(card.id);
      cards.push(card);
    };
    while (cards.length < count) {
      if (this.prefs.series) generateSeries().forEach((c) => { if (cards.length < count) add(c); });
      else add(generateCard());
    }
    return cards;
  }

  persistCards() {
    this.storage.write('cards:last', this.cards);
    const index = this.storage.read('cards:index', {});
    for (const card of this.cards) index[card.id] = { grid: card.grid, numbers: card.numbers, series: card.series, seriesIndex: card.seriesIndex };
    const ids = Object.keys(index);
    if (ids.length > 3000) ids.slice(0, ids.length - 3000).forEach((id) => delete index[id]);
    this.storage.write('cards:index', index);
  }

  savePrefs() {
    this.storage.write('cards:prefs', this.prefs);
    this.storage.write('cards:perPage', this.prefs.perPage);
  }

  syncControls() {
    const p = this.prefs;
    this.$('#cg-count').value = p.count;
    this.$('#cg-count').step = this.step();
    this.root.querySelectorAll('[data-count]').forEach((b) => {
      const n = Number(b.dataset.count);
      b.hidden = p.series && n % 6 !== 0;
      b.classList.toggle('is-active', n === p.count);
      b.setAttribute('aria-pressed', String(n === p.count));
    });
    this.root.querySelector(`[name="cg-type"][value="${p.series ? 'series' : 'single'}"]`).checked = true;
    this.root.querySelector(`[name="cg-per"][value="${p.perPage}"]`).checked = true;
    const title = this.$('#cg-title');
    if (document.activeElement !== title) title.value = p.title === 'BELINGO' ? '' : p.title;
    this.$('#cg-cut').checked = p.cutLines;
    const pages = Math.ceil(this.cards.length / p.perPage);
    const series = p.series ? ` · ${Math.ceil(this.cards.length / 6)} ${Math.ceil(this.cards.length / 6) === 1 ? 'serie' : 'series'}` : '';
    this.$('#cg-summary').innerHTML = `<strong>${this.cards.length}</strong> ${this.cards.length === 1 ? 'cartón' : 'cartones'}${series} · <strong>${pages}</strong> ${pages === 1 ? 'hoja' : 'hojas'} A4`;
  }

  render({ animate = false } = {}) {
    this.syncControls();
    const pages = paginate(this.cards, this.prefs.perPage);
    const host = this.$('#cg-sheets');
    host.innerHTML = pages.map((page, i) => sheetHtml(page, i, pages.length, this.prefs, this.cards.length)).join('');
    if (animate && !document.documentElement.classList.contains('no-anim')) {
      gsap.fromTo(host.querySelectorAll('.sheet-wrap'), { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: 0.45, stagger: 0.05, ease: 'power3.out', clearProps: 'all' });
    }
  }

  async pdf(btn) {
    const label = btn.querySelector('span');
    btn.disabled = true;
    label.textContent = 'Preparando PDF…';
    try {
      await downloadPdf(this.cards, this.prefs);
      label.textContent = 'PDF descargado';
    } catch (e) {
      console.warn(e);
      label.textContent = 'No se pudo crear el PDF';
    }
    setTimeout(() => { label.textContent = 'Descargar PDF'; btn.disabled = false; }, 1800);
  }

  print() {
    document.body.classList.add('printing-cards');
    const done = () => { document.body.classList.remove('printing-cards'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(() => { window.print(); setTimeout(done, 500); }, 50);
  }
}
