const UNITS = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez',
  'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte',
  'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
const TENS = { 3: 'treinta', 4: 'cuarenta', 5: 'cincuenta', 6: 'sesenta', 7: 'setenta', 8: 'ochenta', 9: 'noventa' };

export function numberToWords(n) {
  if (n < 30) return UNITS[n];
  const t = Math.floor(n / 10);
  const u = n % 10;
  return u ? `${TENS[t]} y ${UNITS[u]}` : TENS[t];
}

export function callText(n, withDigits = false) {
  const full = `El ${numberToWords(n)}`;
  if (!withDigits || n < 10) return full;
  const digits = String(n).split('').map((d) => numberToWords(Number(d))).join(', ');
  return `${full}. ${digits.charAt(0).toUpperCase()}${digits.slice(1)}`;
}

export function prizeSpeech(value) {
  const text = String(value ?? '').trim();
  if (!text) return '';
  const money = text.replace(/\s*(€|euros?)$/i, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(money)) return text;
  const [euros, cents] = money.split('.');
  const spokenEuros = `${Number(euros)} ${Number(euros) === 1 ? 'euro' : 'euros'}`;
  const spokenCents = cents ? Number(cents.padEnd(2, '0')) : 0;
  return spokenCents ? `${spokenEuros} con ${spokenCents} céntimos` : spokenEuros;
}

export function winText(kind, prize) {
  const subject = kind === 'line' ? 'la línea' : 'el bingo';
  const amount = prizeSpeech(prize);
  return `¡Enhorabuena por ${subject}!${amount ? ` Has ganado ${amount}.` : ''}`;
}

export function spanishVoiceScore(voice) {
  const identity = `${voice.name || ''} ${voice.voiceURI || ''}`.toLowerCase();
  let score = 0;
  if (/es[-_]es/i.test(voice.lang || '')) score += 30;
  if (/enhanced|premium|mejorad|natural|neural/.test(identity)) score += 100;
  if (/google|microsoft/.test(identity)) score += 30;
  if (/compact|sapi/.test(identity)) score -= 40;
  if (voice.localService) score += 10;
  if (voice.default) score += 5;
  return score;
}

export class SpeechManager {
  constructor(settings) {
    this.settings = settings;
    this.voices = [];
    this.supported = 'speechSynthesis' in window;
    this.listeners = new Set();
    this.unlocked = false;
    this.unlockPromise = null;
    if (this.supported) {
      this.loadVoices();
      speechSynthesis.addEventListener?.('voiceschanged', () => this.loadVoices());
      const unlock = () => this.unlock();
      window.addEventListener('pointerdown', unlock, { once: true });
      window.addEventListener('touchend', unlock, { once: true });
      window.addEventListener('keydown', unlock, { once: true });
    }
  }

  /**
   * Safari blocks later speech calls unless the speech engine was first invoked
   * inside a user gesture. Keep this utterance in the queue until Safari releases
   * the engine so the first real phrase cannot be swallowed by it.
   */
  unlock() {
    if (!this.supported) return Promise.resolve(false);
    if (this.unlockPromise) return this.unlockPromise;
    this.unlocked = true;
    this.unlockPromise = new Promise((resolve) => {
      try {
        speechSynthesis.resume();
        const utterance = new SpeechSynthesisUtterance(' ');
        utterance.lang = 'es-ES';
        utterance.volume = 0.01;
        utterance.rate = 2;
        const finish = (ok) => {
          clearTimeout(guard);
          if (!ok) {
            this.unlocked = false;
            this.unlockPromise = null;
          }
          resolve(ok);
        };
        const guard = setTimeout(() => finish(true), 1200);
        utterance.onend = () => finish(true);
        utterance.onerror = () => finish(false);
        speechSynthesis.speak(utterance);
      } catch {
        this.unlocked = false;
        this.unlockPromise = null;
        resolve(false);
      }
    });
    return this.unlockPromise;
  }

  async testVoice() {
    if (!this.supported) return Promise.resolve(false);
    if (!await this.unlock()) return false;
    return this.sayOne('Prueba de voz. El cuarenta y dos.');
  }

  onVoices(fn) { this.listeners.add(fn); }

  loadVoices() {
    const all = speechSynthesis.getVoices();
    this.voices = all
      .filter((v) => /^es\b|^es[-_]/i.test(v.lang))
      .sort((a, b) => spanishVoiceScore(b) - spanishVoiceScore(a));
    this.listeners.forEach((fn) => fn(this.voices));
  }

  get hasSpanishVoice() { return this.voices.length > 0; }

  pickVoice() {
    return this.voices.find((v) => v.voiceURI === this.settings.voice)
      || this.voices[0]
      || null;
  }

  makeUtterance(text) {
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = this.pickVoice();
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang || 'es-ES';
    utterance.rate = this.settings.speechRate;
    utterance.volume = this.settings.speechVolume;
    return utterance;
  }

  sayOne(text, onStart) {
    return new Promise((resolve) => {
      speechSynthesis.resume();
      const u = this.makeUtterance(text);
      const guard = setTimeout(() => resolve(false), 2500 + text.length * 120);
      const done = (ok) => { clearTimeout(guard); resolve(ok); };
      u.onend = () => done(true);
      u.onerror = () => done(false);
      if (onStart) u.onstart = onStart;
      speechSynthesis.speak(u);
    });
  }

  speakStatus(text) {
    this.queue = (this.queue || Promise.resolve()).then(async () => {
      const enabled = this.supported && this.settings.speech && !this.settings.muted;
      if (enabled && await this.unlock()) await this.sayOne(text);
    });
    return this.queue;
  }

  /**
   * Speaks "El quince, la niña bonita" (and the digits if enabled). `onPhrase` fires when the
   * phrase starts being spoken so the caption appears in sync. Calls never interrupt each other.
   */
  speak(number, { phrase = null, onPhrase } = {}) {
    const run = async () => {
      const enabled = this.supported && this.settings.speech && !this.settings.muted;
      if (!enabled) {
        if (phrase) setTimeout(() => onPhrase?.(), 450);
        return;
      }
      if (!await this.unlock()) return;
      const head = callText(number);
      if (phrase) {
        if (this.settings.announcer === 'picante') {
          let shown = false;
          const show = () => { if (!shown) { shown = true; onPhrase?.(); } };
          const fallback = setTimeout(show, 400);
          await this.sayOne(phrase, () => { clearTimeout(fallback); show(); });
          clearTimeout(fallback);
          show();
        } else {
          await this.sayOne(head);
          let shown = false;
          const show = () => { if (!shown) { shown = true; onPhrase?.(); } };
          const fallback = setTimeout(show, 400);
          await this.sayOne(phrase, () => { clearTimeout(fallback); show(); });
          clearTimeout(fallback);
          show();
        }
      } else {
        await this.sayOne(head);
      }
      if (this.settings.digits && number >= 10) {
        await this.sayOne(String(number).split('').map((d) => numberToWords(Number(d))).join(', '));
      }
    };
    this.queue = (this.queue || Promise.resolve()).then(run, run);
    return this.queue;
  }

  /** Resolves when everything queued so far has been spoken. */
  whenIdle() { return this.queue || Promise.resolve(); }

  stop() {
    if (this.supported) speechSynthesis.cancel();
    this.queue = Promise.resolve();
  }
}
