import { gsap } from 'gsap';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea, [tabindex]:not([tabindex="-1"])';

/** Single modal dialog host with focus trap, Escape handling and promise-based results. */
export class Dialog {
  constructor() {
    this.backdrop = document.createElement('div');
    this.backdrop.className = 'dlg-backdrop';
    this.backdrop.hidden = true;
    this.panel = document.createElement('section');
    this.panel.className = 'dlg';
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-modal', 'true');
    this.backdrop.appendChild(this.panel);
    document.body.appendChild(this.backdrop);
    this.resolver = null;
    this.backdrop.addEventListener('mousedown', (e) => { if (e.target === this.backdrop) this.close(null); });
    this.panel.addEventListener('keydown', (e) => this.onKey(e));
  }

  get isOpen() { return !this.backdrop.hidden; }

  onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(null); return; }
    if (e.key !== 'Tab') return;
    const items = [...this.panel.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items.at(-1);
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  open({ html, className = '', setup }) {
    if (this.isOpen) this.close(null);
    this.returnFocus = document.activeElement;
    this.panel.className = `dlg ${className}`;
    this.panel.innerHTML = html;
    const heading = this.panel.querySelector('h2');
    if (heading) { heading.id = 'dlg-title'; this.panel.setAttribute('aria-labelledby', 'dlg-title'); }
    this.backdrop.hidden = false;
    document.querySelectorAll('.screen').forEach((el) => { el.inert = true; });
    gsap.fromTo(this.backdrop, { opacity: 0 }, { opacity: 1, duration: 0.2 });
    gsap.fromTo(this.panel, { y: 24, scale: 0.97, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.32, ease: 'power3.out' });
    return new Promise((resolve) => {
      this.resolver = resolve;
      setup?.(this.panel, (value) => this.close(value));
      if (!this.panel.contains(document.activeElement)) this.panel.querySelector(FOCUSABLE)?.focus();
    });
  }

  close(value) {
    if (!this.isOpen) return;
    this.backdrop.hidden = true;
    this.panel.innerHTML = '';
    document.querySelectorAll('.screen').forEach((el) => { el.inert = false; });
    const r = this.resolver;
    this.resolver = null;
    this.returnFocus?.focus?.();
    r?.(value);
  }

  confirm({ title, body, confirm = 'Aceptar', cancel = 'Cancelar', danger = false }) {
    return this.open({
      className: 'confirm-dialog',
      html: `<h2>${title}</h2><p class="dlg-body">${body}</p>
        <footer class="dlg-foot"><span class="spacer"></span>
          <button class="btn btn-ghost" data-v="0">${cancel}</button>
          <button class="btn ${danger ? 'btn-danger' : 'btn-gold'}" data-v="1">${confirm}</button></footer>`,
      setup: (root, close) => {
        root.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => close(b.dataset.v === '1')));
        root.querySelector('[data-v="0"]').focus();
      },
    }).then((v) => v === true);
  }
}
