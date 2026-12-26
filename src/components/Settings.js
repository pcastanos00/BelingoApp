import { icon } from '../utils/icons.js';

export const DEFAULT_SETTINGS = {
  mode: 'manual',
  autoInterval: 5,
  effectsVolume: 0.7,
  speechVolume: 1,
  speechRate: 0.95,
  announcer: 'familiar',
  speech: true,
  digits: false,
  repeatCall: false,
  prizeLine: '',
  prizeBingo: '',
  voice: '',
  animations: true,
  quality: 'auto',
  theme: 'noche',
  muted: false,
};

const pct = (v) => `${Math.round(v * 100)} %`;

export class SettingsPanel {
  constructor(settings, speech, { onChange, onOpen }) {
    this.settings = settings;
    this.speech = speech;
    this.onChange = onChange;
    this.onOpen = onOpen;
    this.scrim = document.createElement('div');
    this.scrim.className = 'drawer-scrim';
    this.scrim.hidden = true;
    this.el = document.createElement('aside');
    this.el.className = 'drawer';
    this.el.setAttribute('aria-label', 'Configuración');
    this.el.setAttribute('aria-hidden', 'true');
    this.el.inert = true;
    this.el.innerHTML = `
      <header class="drawer-head"><h2>Configuración</h2><button class="icon-btn" data-close aria-label="Cerrar configuración">${icon('close')}</button></header>
      <div class="drawer-body">
        <section><h3>Partida</h3>
          <div class="row"><span>Modo de extracción</span>
            <div class="segmented small" role="radiogroup" aria-label="Modo">
              <label><input type="radio" name="mode" value="manual"><span>Manual</span></label>
              <label><input type="radio" name="mode" value="auto"><span>Automático</span></label>
            </div></div>
          <div class="row"><span>Intervalo automático</span>
            <div class="segmented small" role="radiogroup" aria-label="Intervalo">
              ${[3, 5, 7, 10, 15].map((s) => `<label><input type="radio" name="autoInterval" value="${s}"><span>${s} s</span></label>`).join('')}
            </div></div>
        </section>
        <section><h3>Locutor</h3>
          <div class="row"><span>Estilo</span>
            <div class="segmented small" role="radiogroup" aria-label="Estilo del locutor">
              <label><input type="radio" name="announcer" value="clasico"><span>Clásico</span></label>
              <label><input type="radio" name="announcer" value="familiar"><span>Familiar</span></label>
              <label><input type="radio" name="announcer" value="tradicional"><span>Tradicional</span></label>
              <label><input type="radio" name="announcer" value="picante"><span>+18</span></label>
            </div></div>
          <button class="btn btn-ghost wide" data-act="phrases">${icon('line')}<span>Editar expresiones</span></button>
        </section>
        <section><h3>Locución</h3>
          <label class="row switch"><span>Cantar los números</span><input type="checkbox" name="speech" role="switch"></label>
          <label class="row"><span>Voz</span><select name="voice"></select></label>
          <button class="btn btn-ghost wide" data-act="test-voice">${icon('play')}<span>Probar voz</span></button>
          <label class="row range"><span>Volumen de voz <output data-for="speechVolume"></output></span><input type="range" name="speechVolume" min="0" max="1" step="0.05"></label>
          <label class="row range"><span>Velocidad <output data-for="speechRate"></output></span><input type="range" name="speechRate" min="0.6" max="1.4" step="0.05"></label>
          <label class="row switch"><span>Decir también las cifras<small>«El cuarenta y dos. Cuatro, dos»</small></span><input type="checkbox" name="digits" role="switch"></label>
          <label class="row switch"><span>Repetir cada número</span><input type="checkbox" name="repeatCall" role="switch"></label>
        </section>
        <section><h3>Premios</h3>
          <label class="row prize"><span>Premio de la línea</span><input type="text" name="prizeLine" maxlength="80" placeholder="Ej. un chorizo y un vino" autocomplete="off"></label>
          <label class="row prize"><span>Premio del bingo</span><input type="text" name="prizeBingo" maxlength="80" placeholder="Ej. un jamón y un vino" autocomplete="off"></label>
        </section>
        <section><h3>Sonido</h3>
          <label class="row range"><span>Volumen de efectos <output data-for="effectsVolume"></output></span><input type="range" name="effectsVolume" min="0" max="1" step="0.05"></label>
          <label class="row switch"><span>Silenciar todo</span><input type="checkbox" name="muted" role="switch"></label>
        </section>
        <section><h3>Imagen</h3>
          <label class="row switch"><span>Animaciones</span><input type="checkbox" name="animations" role="switch"></label>
          <div class="row"><span>Calidad gráfica</span>
            <div class="segmented small" role="radiogroup" aria-label="Calidad">
              <label><input type="radio" name="quality" value="auto"><span>Auto</span></label>
              <label><input type="radio" name="quality" value="high"><span>Alta</span></label>
              <label><input type="radio" name="quality" value="low"><span>Ahorro</span></label>
            </div></div>
          <div class="row"><span>Tema</span>
            <div class="segmented small" role="radiogroup" aria-label="Tema">
              <label><input type="radio" name="theme" value="noche"><span>Noche</span></label>
              <label><input type="radio" name="theme" value="salon"><span>Salón</span></label>
              <label><input type="radio" name="theme" value="torrelodones"><span>Torrelodones</span></label>
              <label><input type="radio" name="theme" value="contraste"><span>Contraste</span></label>
            </div></div>
          <button class="btn btn-ghost wide" data-act="fullscreen">${icon('maximize')}<span>Pantalla completa</span></button>
        </section>
      </div>`;
    document.body.append(this.scrim, this.el);
    this.scrim.addEventListener('click', () => this.close());
    this.el.querySelector('[data-close]').addEventListener('click', () => this.close());
    this.el.addEventListener('input', (e) => this.handle(e));
    this.el.addEventListener('change', (e) => this.handle(e));
    this.refreshVoices();
    this.sync();
  }

  get isOpen() { return this.el.classList.contains('open'); }

  handle(e) {
    const { name, type } = e.target;
    if (!name || !(name in this.settings)) return;
    let value;
    if (type === 'checkbox') value = e.target.checked;
    else if (type === 'range') value = Number(e.target.value);
    else if (name === 'autoInterval') value = Number(e.target.value);
    else value = e.target.value;
    if (e.type === 'input' && type !== 'range') return;
    if (this.settings[name] === value) { this.sync(); return; }
    const previous = this.settings[name];
    this.settings[name] = value;
    this.sync();
    this.onChange(name, previous);
  }

  sync() {
    for (const input of this.el.querySelectorAll('input, select')) {
      const v = this.settings[input.name];
      if (input.type === 'checkbox') input.checked = !!v;
      else if (input.type === 'radio') input.checked = String(v) === input.value;
      else input.value = v;
    }
    this.el.querySelector('[data-for="speechVolume"]').textContent = pct(this.settings.speechVolume);
    this.el.querySelector('[data-for="effectsVolume"]').textContent = pct(this.settings.effectsVolume);
    this.el.querySelector('[data-for="speechRate"]').textContent = `${this.settings.speechRate.toFixed(2).replace('.', ',')}×`;
  }

  refreshVoices() {
    const select = this.el.querySelector('[name="voice"]');
    const voices = this.speech.voices;
    select.innerHTML = `<option value="">${voices.length ? 'Automática (la voz más natural)' : 'Sin voces en español'}</option>`
      + voices.map((v) => `<option value="${v.voiceURI}">${v.name} · ${v.lang}</option>`).join('');
    select.value = this.settings.voice;
    if (select.value !== this.settings.voice) select.value = '';
  }

  open() {
    this.onOpen?.();
    this.returnFocus = document.activeElement;
    this.sync();
    this.scrim.hidden = false;
    this.el.inert = false;
    this.el.setAttribute('aria-hidden', 'false');
    requestAnimationFrame(() => this.el.classList.add('open'));
    this.el.querySelector('[data-close]').focus();
  }

  close() {
    this.el.classList.remove('open');
    this.el.setAttribute('aria-hidden', 'true');
    this.el.inert = true;
    this.scrim.hidden = true;
    this.returnFocus?.focus?.();
  }
}
