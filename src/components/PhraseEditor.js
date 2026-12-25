import { cssBall } from './Board.js';
import { icon } from '../utils/icons.js';
import { ANNOUNCER_MODES } from '../services/Announcer.js';

/** Opens the announcer phrase editor inside the shared dialog. */
export function openPhraseEditor(dialog, announcer, { toast }) {
  const mode = announcer.settings.announcer === 'clasico' ? 'familiar' : announcer.settings.announcer;
  const modeName = ANNOUNCER_MODES[mode];
  const rows = Array.from({ length: 90 }, (_, i) => {
    const n = i + 1;
    const custom = announcer.isCustom(n, mode);
    const text = announcer.editableText(n, mode);
    return `<li data-n="${n}">${cssBall(n)}<textarea aria-label="Expresiones ${modeName} del ${n}" data-n="${n}" class="${custom ? 'custom' : ''}" rows="${Math.max(1, text.split('\n').length)}">${text.replace(/</g, '&lt;')}</textarea></li>`;
  }).join('');
  return dialog.open({
    className: 'phrases-dialog',
    html: `
      <header class="dlg-head"><div><h2>Expresiones · ${modeName}</h2></div>
        <button class="icon-btn" data-dlg="cancel" aria-label="Cerrar">${icon('close')}</button></header>
      <div class="phrase-tools"><input type="search" placeholder="Buscar número o texto" aria-label="Buscar" data-search>
        <span data-custom-count></span></div>
      <ul class="phrase-list">${rows}</ul>
      <footer class="dlg-foot">
        <button class="btn btn-ghost" data-restore>${icon('restart')}<span>Restaurar originales</span></button>
        <span class="spacer"></span>
        <button class="btn btn-ghost" data-dlg="cancel">Cancelar</button>
        <button class="btn btn-gold" data-save>${icon('check')}<span>Guardar</span></button>
      </footer>`,
    setup: (root, close) => {
      const count = root.querySelector('[data-custom-count]');
      const refresh = () => {
        const n = root.querySelectorAll('textarea.custom').length;
        count.textContent = n ? `${n} personalizadas` : '';
      };
      refresh();
      root.querySelectorAll('textarea').forEach((ta) => ta.addEventListener('input', () => {
        ta.classList.add('custom');
        ta.rows = Math.max(1, ta.value.split('\n').length);
        refresh();
      }));
      root.querySelector('[data-search]').addEventListener('input', (e) => {
        const q = e.target.value.trim().toLowerCase();
        root.querySelectorAll('.phrase-list li').forEach((li) => {
          li.hidden = !!q && li.dataset.n !== q && !li.querySelector('textarea').value.toLowerCase().includes(q);
        });
      });
      root.querySelectorAll('[data-dlg="cancel"]').forEach((b) => b.addEventListener('click', () => close(false)));
      root.querySelector('[data-restore]').addEventListener('click', () => {
        announcer.restore(mode);
        root.querySelectorAll('textarea').forEach((ta) => {
          ta.value = announcer.editableText(Number(ta.dataset.n), mode);
          ta.classList.remove('custom');
        });
        refresh();
        toast('Se han restaurado las expresiones originales.');
      });
      root.querySelector('[data-save]').addEventListener('click', () => {
        root.querySelectorAll('textarea').forEach((ta) => announcer.setOverride(Number(ta.dataset.n), ta.value, mode));
        announcer.save();
        const custom = announcer.customCount(mode);
        toast(custom ? `Guardadas ${custom} expresiones de ${modeName}.` : `Expresiones originales de ${modeName}.`);
        close(true);
      });
    },
  });
}
