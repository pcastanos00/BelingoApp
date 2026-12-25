import available from 'virtual:sounds';

const SOUNDS = {
  spin: 'spin',
  clack: 'clack',
  exit: 'exit',
  reveal: 'reveal',
  click: 'click',
  line: 'line',
  bingo: 'bingo',
  applause: 'applause',
};

/**
 * Plays local effect files from public/sounds/<name>.(mp3|ogg|wav|m4a).
 * Only files present when the app was started/built are requested; missing ones are skipped silently.
 */
export class AudioManager {
  constructor(settings) {
    this.settings = settings;
    this.cache = new Map();
    this.missing = new Set();
    this.unlocked = false;
    this.unlockHandlers = new Map();
    const unlock = () => this.unlock();
    for (const event of ['pointerdown', 'touchend', 'keydown']) {
      window.addEventListener(event, unlock);
      this.unlockHandlers.set(event, unlock);
    }
  }

  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    for (const event of this.unlockHandlers.keys()) {
      window.removeEventListener(event, this.unlockHandlers.get(event));
    }
    // Safari permits later HTMLAudioElement playback when the same element
    // was first started inside the initial touch/keyboard gesture.
    for (const audio of this.cache.values()) {
      const volume = audio.volume;
      audio.volume = 0;
      const result = audio.play();
      result?.then(() => {
        audio.pause();
        audio.currentTime = 0;
        audio.volume = volume;
      }).catch(() => { audio.volume = volume; });
    }
  }

  get volume() {
    return this.settings.muted ? 0 : this.settings.effectsVolume;
  }

  /** Picks the best available file for a sound, or null if it was not provided. */
  fileFor(name) {
    const audio = this.probe || (this.probe = new Audio());
    const candidates = available.filter((f) => f.replace(/\.[^.]+$/, '') === name);
    return candidates.find((f) => audio.canPlayType(`audio/${f.split('.').pop().replace('mp3', 'mpeg')}`)) || null;
  }

  load(name) {
    if (this.cache.has(name)) return this.cache.get(name);
    const file = this.fileFor(name);
    if (!file) { this.missing.add(name); return null; }
    const audio = new Audio();
    audio.preload = 'auto';
    audio.addEventListener('error', () => this.missing.add(name));
    audio.src = `${import.meta.env.BASE_URL}sounds/${file}`;
    this.cache.set(name, audio);
    return audio;
  }

  preload() { Object.values(SOUNDS).forEach((n) => this.load(n)); }

  play(name, { volume = 1, loop = false } = {}) {
    if (!this.unlocked || this.volume === 0 || this.missing.has(name)) return null;
    const base = this.load(name);
    if (!base || base.readyState < 2) return null;
    const node = base;
    node.loop = loop;
    node.volume = Math.min(1, this.volume * volume);
    node.currentTime = 0;
    node.play().catch(() => {});
    return node;
  }

  stop(name) {
    const a = this.cache.get(name);
    if (a) { a.pause(); a.currentTime = 0; }
  }
}
