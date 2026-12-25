import repertoire from '../data/bingoPhrases.json';

export const ANNOUNCER_MODES = {
  clasico: 'Clásico',
  familiar: 'Familiar',
  tradicional: 'Tradicional',
  picante: 'Picante (+18)',
};

/** Picks one popular phrase per number for each game, honouring the selected announcer style. */
export class Announcer {
  constructor(storage, settings) {
    this.storage = storage;
    this.settings = settings;
    this.overrides = storage.read('phrases:overrides', {});
    // Migrate the old unscoped format, which applied familiar phrases to every mode.
    if (Object.keys(this.overrides).some((key) => Array.isArray(this.overrides[key]))) {
      this.overrides = { familiar: this.overrides };
      this.storage.write('phrases:overrides', this.overrides);
    }
    this.picks = {};
    this.gameKey = null;
  }

  defaults(n, mode = this.settings.announcer) {
    const list = repertoire.numbers[n] || [];
    if (mode === 'picante') {
      const adult = list.filter((p) => p.adult);
      return (adult.length ? adult : list.filter((p) => !p.family)).map((p) => p.text);
    }
    if (mode === 'tradicional') return list.filter((p) => !p.adult || p.origin === 'tradicional').map((p) => p.text);
    return list.filter((p) => p.family && !p.adult).map((p) => p.text);
  }

  options(n, mode = this.settings.announcer) {
    if (mode === 'clasico') return [];
    const custom = this.overrides[mode]?.[n];
    return custom?.length ? custom : this.defaults(n, mode);
  }

  /** Resets the random choices so each game sounds different. */
  startGame(key) {
    if (key === this.gameKey) return;
    this.gameKey = key;
    this.picks = {};
  }

  phraseFor(n) {
    const options = this.options(n);
    if (!options.length) return null;
    const key = `${this.settings.announcer}:${n}`;
    if (!(key in this.picks) || !options.includes(this.picks[key])) {
      this.picks[key] = options[Math.floor(Math.random() * options.length)];
    }
    return this.picks[key];
  }

  /** Editable text: one phrase per line for every number. */
  editableText(n, mode = this.settings.announcer) {
    const editableMode = mode === 'clasico' ? 'familiar' : mode;
    return (this.overrides[editableMode]?.[n] || this.defaults(n, editableMode)).join('\n');
  }

  setOverride(n, text, mode = this.settings.announcer) {
    const editableMode = mode === 'clasico' ? 'familiar' : mode;
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 8).map((l) => l.slice(0, 240));
    const defaults = this.defaults(n, editableMode);
    if (!lines.length || lines.join('\n') === defaults.join('\n')) {
      if (this.overrides[editableMode]) delete this.overrides[editableMode][n];
      if (this.overrides[editableMode] && !Object.keys(this.overrides[editableMode]).length) delete this.overrides[editableMode];
    } else {
      this.overrides[editableMode] ||= {};
      this.overrides[editableMode][n] = lines;
    }
  }

  save() {
    this.storage.write('phrases:overrides', this.overrides);
    this.picks = {};
  }

  restore(mode = this.settings.announcer) {
    const editableMode = mode === 'clasico' ? 'familiar' : mode;
    delete this.overrides[editableMode];
    if (Object.keys(this.overrides).length) this.storage.write('phrases:overrides', this.overrides);
    else this.storage.remove('phrases:overrides');
    this.picks = {};
  }

  customCount(mode = this.settings.announcer) {
    const editableMode = mode === 'clasico' ? 'familiar' : mode;
    return Object.keys(this.overrides[editableMode] || {}).length;
  }

  isCustom(n, mode = this.settings.announcer) {
    const editableMode = mode === 'clasico' ? 'familiar' : mode;
    return !!this.overrides[editableMode]?.[n];
  }
}

export function captionText(phrase) {
  if (!phrase) return '';
  const i = phrase.search(/\p{L}/u);
  return i < 0 ? phrase : phrase.slice(0, i) + phrase[i].toUpperCase() + phrase.slice(i + 1);
}
