const COLS = 9;

function columnRange(c) {
  const start = c === 0 ? 1 : c * 10;
  const end = c === 8 ? 90 : c * 10 + 9;
  return Array.from({ length: end - start + 1 }, (_, i) => start + i);
}

function randInt(max) {
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  do { crypto.getRandomValues(buf); } while (buf[0] >= limit);
  return buf[0] % max;
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Places per-column numbers into a 3x9 grid with exactly 5 numbers per row. */
function layoutGrid(columns) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const load = [0, 0, 0];
    const rowsByCol = new Array(COLS);
    const order = shuffle([...Array(COLS).keys()]).sort((a, b) => columns[b].length - columns[a].length);
    let ok = true;
    for (const c of order) {
      const k = columns[c].length;
      const rows = shuffle([0, 1, 2]).sort((a, b) => load[a] - load[b]).slice(0, k);
      if (rows.some((r) => load[r] >= 5)) { ok = false; break; }
      rows.forEach((r) => load[r]++);
      rowsByCol[c] = rows.sort((a, b) => a - b);
    }
    if (!ok || load.some((l) => l !== 5)) continue;
    const grid = Array.from({ length: 3 }, () => Array(COLS).fill(null));
    for (let c = 0; c < COLS; c++) {
      const nums = [...columns[c]].sort((a, b) => a - b);
      rowsByCol[c].forEach((r, i) => { grid[r][c] = nums[i]; });
    }
    return grid;
  }
  return null;
}

export function makeId() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => alphabet[randInt(alphabet.length)]).join('');
}

function toCard(grid, extra = {}) {
  const numbers = [];
  for (let c = 0; c < COLS; c++) for (let r = 0; r < 3; r++) if (grid[r][c] != null) numbers.push(grid[r][c]);
  return { id: makeId(), grid, numbers: numbers.sort((a, b) => a - b), ...extra };
}

export function generateCard() {
  for (;;) {
    const counts = Array(COLS).fill(1);
    let extra = 6;
    while (extra > 0) {
      const c = randInt(COLS);
      if (counts[c] < 3) { counts[c]++; extra--; }
    }
    const columns = counts.map((k, c) => shuffle(columnRange(c)).slice(0, k));
    const grid = layoutGrid(columns);
    if (grid) return toCard(grid);
  }
}

/** Six cards that together contain every number 1–90 exactly once. */
export function generateSeries(seriesId = makeId()) {
  for (;;) {
    const pools = Array.from({ length: COLS }, (_, c) => shuffle(columnRange(c)));
    const cardCols = Array.from({ length: 6 }, () => Array.from({ length: COLS }, () => []));
    const need = Array(6).fill(6);
    pools.forEach((pool, c) => { for (let k = 0; k < 6; k++) cardCols[k][c].push(pool.pop()); });
    const colOrder = [...Array(COLS).keys()].sort((a, b) => pools[b].length - pools[a].length);
    let ok = true;
    for (const c of colOrder) {
      const extras = pools[c].length;
      const cards = shuffle([...Array(6).keys()]).sort((a, b) => need[b] - need[a]).slice(0, extras);
      if (cards.some((k) => need[k] <= 0)) { ok = false; break; }
      for (const k of cards) { cardCols[k][c].push(pools[c].pop()); need[k]--; }
    }
    if (!ok || need.some((n) => n !== 0)) continue;
    const grids = cardCols.map(layoutGrid);
    if (grids.some((g) => !g)) continue;
    return grids.map((g, i) => toCard(g, { series: seriesId, seriesIndex: i + 1 }));
  }
}

export function generateCards(count, { series = false } = {}) {
  count = Math.max(1, Math.min(120, Math.floor(count) || 1));
  const cards = [];
  const seen = new Set();
  const ids = new Set();
  const push = (card) => {
    const key = card.numbers.join(',');
    if (seen.has(key)) return false;
    while (ids.has(card.id)) card.id = makeId();
    seen.add(key);
    ids.add(card.id);
    cards.push(card);
    return true;
  };
  if (series) {
    while (cards.length < count) {
      for (const card of generateSeries()) {
        if (cards.length >= count) break;
        push(card);
      }
    }
  } else {
    while (cards.length < count) push(generateCard());
  }
  return cards;
}
