export class StorageManager {
  constructor(prefix = 'bingo-90') { this.prefix = prefix; }
  read(key, fallback = null) {
    try { return JSON.parse(localStorage.getItem(`${this.prefix}:${key}`)) ?? fallback; }
    catch { return fallback; }
  }
  write(key, value) {
    try { localStorage.setItem(`${this.prefix}:${key}`, JSON.stringify(value)); return true; }
    catch { return false; }
  }
  remove(key) { localStorage.removeItem(`${this.prefix}:${key}`); }
}
