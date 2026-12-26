import { describe, it, expect, beforeEach } from 'vitest';
import { BingoEngine, PHASES, secureRandomInt } from '../src/core/BingoEngine.js';
import { generateCard, generateSeries, generateCards } from '../src/core/CardGenerator.js';
import { callText, numberToWords, spanishVoiceScore, SpeechManager, winText } from '../src/services/SpeechManager.js';

function drawOne(engine) {
  const n = engine.beginDraw();
  engine.finishDraw();
  return n;
}

function columnOf(n) {
  return n === 90 ? 8 : Math.floor(n / 10);
}

function expectValidCard(card) {
  expect(card.numbers).toHaveLength(15);
  expect(new Set(card.numbers).size).toBe(15);
  for (const row of card.grid) {
    expect(row).toHaveLength(9);
    expect(row.filter((n) => n != null)).toHaveLength(5);
  }
  for (let c = 0; c < 9; c++) {
    const col = card.grid.map((row) => row[c]).filter((n) => n != null);
    expect(col.length).toBeGreaterThanOrEqual(1);
    expect(col.length).toBeLessThanOrEqual(3);
    expect([...col].sort((a, b) => a - b)).toEqual(col);
    col.forEach((n) => expect(columnOf(n)).toBe(c));
  }
}

describe('BingoEngine', () => {
  let engine;
  beforeEach(() => { engine = new BingoEngine(); engine.start(); });

  it('extrae las 90 bolas sin repeticiones y finaliza', () => {
    const seen = new Set();
    for (let i = 0; i < 90; i++) {
      const n = drawOne(engine);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(90);
      expect(seen.has(n)).toBe(false);
      seen.add(n);
    }
    expect(engine.phase).toBe(PHASES.FINALIZADO);
    expect(engine.beginDraw()).toBeNull();
  });

  it('impide extracciones simultáneas', () => {
    expect(engine.beginDraw()).not.toBeNull();
    expect(engine.beginDraw()).toBeNull();
    engine.finishDraw();
    expect(engine.beginDraw()).not.toBeNull();
  });

  it('no extrae mientras está en pausa', () => {
    drawOne(engine);
    expect(engine.pause()).toBe(true);
    expect(engine.beginDraw()).toBeNull();
    engine.resume();
    expect(engine.beginDraw()).not.toBeNull();
  });

  it('recupera una partida guardada, incluso si se cerró a mitad de extracción', () => {
    drawOne(engine);
    drawOne(engine);
    engine.beginDraw();
    const saved = JSON.parse(JSON.stringify(engine.serialize()));
    const restored = new BingoEngine(saved);
    expect(restored.drawn).toEqual(engine.drawn);
    expect(restored.phase).toBe(PHASES.MOSTRANDO);
    expect(restored.remaining).toBe(87);
    expect(restored.canDraw()).toBe(true);
  });

  it('ignora estados guardados corruptos', () => {
    const restored = new BingoEngine({ drawn: [1, 1], order: [1] });
    expect(restored.hasGame).toBe(false);
  });

  it('valida números de línea y bingo', () => {
    const drawn = Array.from({ length: 5 }, () => drawOne(engine));
    expect(engine.validateNumbers(drawn, 5).valid).toBe(true);
    expect(engine.validateNumbers([drawn[0], drawn[0], drawn[1], drawn[2], drawn[3]], 5).duplicates).toEqual([drawn[0]]);
    const pending = engine.pending[0];
    const res = engine.validateNumbers([...drawn.slice(0, 4), pending], 5);
    expect(res.valid).toBe(false);
    expect(res.missing).toEqual([pending]);
    expect(engine.validateNumbers(drawn.slice(0, 4), 5).complete).toBe(false);
    expect(engine.validateNumbers([0, ...drawn.slice(1)], 5).invalid).toEqual([0]);
  });

  it('comprueba cartones guardados por fila y completos', () => {
    const card = generateCard();
    const row = card.grid[1].filter((n) => n != null);
    engine.state.order = [...row, ...engine.state.order.filter((n) => !row.includes(n))];
    row.forEach(() => drawOne(engine));
    expect(engine.validateCard(card, 'line')).toMatchObject({ valid: true, row: 2 });
    expect(engine.validateCard(card, 'bingo').valid).toBe(false);
  });

  it('registra línea y bingo con el estado correcto', () => {
    drawOne(engine);
    expect(engine.beginCheck('line')).toBe(true);
    expect(engine.phase).toBe(PHASES.LINEA);
    engine.grantLine();
    expect(engine.state.lineGranted).toBe(true);
    expect(engine.beginCheck('line')).toBe(false);
    expect(engine.beginCheck('bingo')).toBe(true);
    engine.grantBingo();
    expect(engine.phase).toBe(PHASES.FINALIZADO);
    expect(engine.state.finishedAt).toBeGreaterThan(0);
  });

  it('genera enteros aleatorios uniformes en el rango', () => {
    const counts = Array(6).fill(0);
    for (let i = 0; i < 6000; i++) counts[secureRandomInt(6)]++;
    counts.forEach((c) => { expect(c).toBeGreaterThan(800); expect(c).toBeLessThan(1200); });
  });
});

describe('CardGenerator', () => {
  it('genera miles de cartones válidos', () => {
    for (let i = 0; i < 3000; i++) expectValidCard(generateCard());
  });

  it('genera series de seis cartones con los 90 números exactamente una vez', () => {
    for (let i = 0; i < 300; i++) {
      const series = generateSeries();
      expect(series).toHaveLength(6);
      series.forEach(expectValidCard);
      const all = series.flatMap((c) => c.numbers).sort((a, b) => a - b);
      expect(all).toEqual(Array.from({ length: 90 }, (_, k) => k + 1));
    }
  });

  it('evita cartones e identificadores duplicados en un lote', () => {
    const cards = generateCards(120);
    expect(cards).toHaveLength(120);
    expect(new Set(cards.map((c) => c.id)).size).toBe(120);
    expect(new Set(cards.map((c) => c.numbers.join())).size).toBe(120);
    expect(generateCards(500)).toHaveLength(120);
    expect(generateCards(14, { series: true }).filter((c) => c.series)).toHaveLength(14);
  });
});

describe('Locución', () => {
  it('construye los números en español', () => {
    expect(callText(7)).toBe('El siete');
    expect(callText(23)).toBe('El veintitrés');
    expect(callText(45)).toBe('El cuarenta y cinco');
    expect(callText(88)).toBe('El ochenta y ocho');
    expect(callText(90)).toBe('El noventa');
    expect(callText(42, true)).toBe('El cuarenta y dos. Cuatro, dos');
    expect(numberToWords(16)).toBe('dieciséis');
  });
});

describe('Locutor', async () => {
  const { Announcer } = await import('../src/services/Announcer.js');
  const repertoire = (await import('../src/data/bingoPhrases.json')).default;
  const memory = () => { const m = {}; return { read: (k, d) => m[k] ?? d, write: (k, v) => { m[k] = v; }, remove: (k) => { delete m[k]; } }; };
  const adult = new Set(Object.values(repertoire.numbers).flat().filter((p) => p.adult || !p.family).map((p) => p.text));

  it('el modo familiar nunca usa expresiones picantes y cubre los 90 números', () => {
    const a = new Announcer(memory(), { announcer: 'familiar' });
    for (let n = 1; n <= 90; n++) {
      expect(a.options(n).length).toBeGreaterThan(0);
      a.options(n).forEach((t) => expect(adult.has(t)).toBe(false));
    }
  });

  it('el modo +18 tiene una expresión picante para cada número', () => {
    const a = new Announcer(memory(), { announcer: 'picante' });
    for (let n = 1; n <= 90; n++) {
      const phrase = a.phraseFor(n);
      expect(repertoire.numbers[n].find((p) => p.text === phrase)?.adult).toBe(true);
      expect(phrase).toMatch(n === 90 ? /^¡El noventa! / : /^El /);
    }
  });

  it('usa las frases completas del repertorio +18 del usuario', () => {
    expect(repertoire.numbers['2'].find((p) => p.adult).text)
      .toBe('El dos, quítate las bragas, que estamos solos los dos');
    expect(repertoire.numbers['13'].find((p) => p.adult).text)
      .toBe('El trece, cuanto más presume, menos le crece');
    expect(repertoire.numbers['48'].find((p) => p.adult).text)
      .toBe('El cuarenta y ocho, dijo que era un tigre y resultó ser Pinocho');
    expect(repertoire.numbers['69'].find((p) => p.adult).text)
      .toBe('El sesenta y nueve, tú no hables, que se te mueve');
    expect(repertoire.numbers['90'].find((p) => p.adult).text)
      .toBe('¡El noventa! Suelta esas dos bolas, que esas no entran en la cuenta');
  });

  it('el modo clásico solo canta el número y las personalizadas se pueden restaurar', () => {
    const a = new Announcer(memory(), { announcer: 'clasico' });
    expect(a.phraseFor(15)).toBeNull();
    a.settings.announcer = 'familiar';
    a.setOverride(15, 'la edad de Lucía');
    a.save();
    expect(a.phraseFor(15)).toBe('la edad de Lucía');
    a.restore();
    expect(a.phraseFor(15)).toBe('la niña bonita');
  });

  it('edita cada modo por separado', () => {
    const store = memory();
    const a = new Announcer(store, { announcer: 'picante' });
    const original = a.phraseFor(48);
    a.setOverride(48, 'El cuarenta y ocho, prueba +18', 'picante');
    a.save();
    expect(a.phraseFor(48)).toBe('El cuarenta y ocho, prueba +18');
    expect(new Announcer(store, { announcer: 'familiar' }).phraseFor(48)).toBe('¡sale el bizcocho!');
    a.restore('picante');
    expect(a.phraseFor(48)).toBe(original);
  });

  it('desbloquea SpeechSynthesis durante el primer gesto del usuario', () => {
    const handlers = {};
    const spoken = [];
    const oldWindow = globalThis.window;
    const oldSpeech = globalThis.speechSynthesis;
    const oldUtterance = globalThis.SpeechSynthesisUtterance;
    globalThis.window = { addEventListener: (name, fn) => { handlers[name] = fn; } };
    globalThis.speechSynthesis = {
      getVoices: () => [],
      addEventListener() {},
      resume() {},
      speak: (u) => { spoken.push(u); u.onend?.(); },
    };
    globalThis.window.speechSynthesis = globalThis.speechSynthesis;
    globalThis.SpeechSynthesisUtterance = class {
      constructor(text) { this.text = text; }
    };
    try {
      const manager = new SpeechManager({ announcer: 'familiar' });
      expect(manager.unlocked).toBe(false);
      handlers.pointerdown();
      expect(manager.unlocked).toBe(true);
      expect(spoken).toHaveLength(1);
      expect(spoken[0]).toMatchObject({ text: ' ', volume: 0.01, lang: 'es-ES' });
    } finally {
      globalThis.window = oldWindow;
      globalThis.speechSynthesis = oldSpeech;
      globalThis.SpeechSynthesisUtterance = oldUtterance;
    }
  });

  it('prioriza una voz española mejorada sobre la compacta', () => {
    const compact = { name: 'Mónica', lang: 'es-ES', voiceURI: 'com.apple.voice.compact.es-ES.Monica', localService: true };
    const enhanced = { name: 'Mónica (Mejorada)', lang: 'es-ES', voiceURI: 'com.apple.voice.enhanced.es-ES.Monica', localService: true };
    expect(spanishVoiceScore(enhanced)).toBeGreaterThan(spanishVoiceScore(compact));

    const manager = Object.create(SpeechManager.prototype);
    manager.settings = { voice: compact.voiceURI };
    manager.voices = [enhanced, compact];
    expect(manager.pickVoice()).toBe(compact);

    manager.settings.voice = '';
    expect(manager.pickVoice()).toBe(enhanced);
  });

  it('respeta el silencio en las locuciones de estado', async () => {
    const manager = Object.create(SpeechManager.prototype);
    manager.supported = true;
    manager.settings = { speech: true, muted: true };
    manager.unlock = async () => true;
    const spoken = [];
    manager.sayOne = async (text) => spoken.push(text);

    await manager.speakStatus('Partida en pausa.');
    expect(spoken).toEqual([]);

    manager.settings.muted = false;
    await manager.speakStatus('Empieza la partida.');
    expect(spoken).toEqual(['Empieza la partida.']);
  });

  it('anuncia la enhorabuena con el premio configurado', () => {
    expect(winText('line', '50')).toBe('¡Enhorabuena por la línea! Has ganado 50 euros.');
    expect(winText('bingo', '1 €')).toBe('¡Enhorabuena por el bingo! Has ganado 1 euro.');
    expect(winText('bingo', '12,5')).toBe('¡Enhorabuena por el bingo! Has ganado 12 euros con 50 céntimos.');
    expect(winText('bingo', 'un jamón y un vino')).toBe('¡Enhorabuena por el bingo! Has ganado un jamón y un vino.');
    expect(winText('line', '')).toBe('¡Enhorabuena por la línea!');
  });
});
