import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

/** Small SQLite persistence layer for rooms, players, cards and finished games. */
export class Store {
  constructor(file) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS rooms (
        code TEXT PRIMARY KEY,
        host_token TEXT NOT NULL,
        data TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS players (
        id TEXT PRIMARY KEY,
        room_code TEXT NOT NULL,
        token TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        avatar TEXT NOT NULL,
        data TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS cards (
        id TEXT NOT NULL,
        room_code TEXT NOT NULL,
        player_id TEXT NOT NULL,
        game_number INTEGER NOT NULL,
        grid TEXT NOT NULL,
        numbers TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (room_code, id)
      );
      CREATE TABLE IF NOT EXISTS games (
        room_code TEXT NOT NULL,
        game_number INTEGER NOT NULL,
        started_at INTEGER,
        finished_at INTEGER,
        drawn TEXT NOT NULL,
        winners TEXT NOT NULL,
        PRIMARY KEY (room_code, game_number)
      );
      CREATE INDEX IF NOT EXISTS players_room ON players(room_code);
    `);
    this.q = {
      saveRoom: this.db.prepare(`INSERT INTO rooms (code, host_token, data, updated_at) VALUES (?, ?, ?, ?)
        ON CONFLICT(code) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`),
      savePlayer: this.db.prepare(`INSERT INTO players (id, room_code, token, name, avatar, data, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET name = excluded.name, avatar = excluded.avatar, data = excluded.data, updated_at = excluded.updated_at`),
      deletePlayer: this.db.prepare('DELETE FROM players WHERE id = ?'),
      saveCard: this.db.prepare(`INSERT OR REPLACE INTO cards (id, room_code, player_id, game_number, grid, numbers, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`),
      saveGame: this.db.prepare(`INSERT INTO games (room_code, game_number, started_at, finished_at, drawn, winners) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(room_code, game_number) DO UPDATE SET finished_at = excluded.finished_at, drawn = excluded.drawn, winners = excluded.winners`),
      rooms: this.db.prepare('SELECT code, host_token, data FROM rooms WHERE updated_at > ?'),
      playersOf: this.db.prepare('SELECT id, token, name, avatar, data FROM players WHERE room_code = ?'),
      cardsOf: this.db.prepare('SELECT id, grid, numbers, game_number FROM cards WHERE room_code = ? AND player_id = ? AND game_number = ?'),
    };
  }

  saveRoom(room) {
    this.q.saveRoom.run(room.code, room.hostToken, JSON.stringify(room.toJSON()), Date.now());
  }

  savePlayer(room, p) {
    const data = { marks: p.marks, cooldownUntil: p.cooldownUntil, joinedAt: p.joinedAt, deal: p.deal, cardIds: p.cards.map((c) => c.id) };
    this.q.savePlayer.run(p.id, room.code, p.token, p.name, p.avatar, JSON.stringify(data), Date.now());
  }

  deletePlayer(id) { this.q.deletePlayer.run(id); }

  saveCards(room, player, deal) {
    const now = Date.now();
    for (const c of player.cards) {
      this.q.saveCard.run(c.id, room.code, player.id, deal, JSON.stringify(c.grid), JSON.stringify(c.numbers), now);
    }
  }

  saveGame(room) {
    const s = room.engine.state;
    this.q.saveGame.run(room.code, s.gameNumber, s.startedAt, s.finishedAt, JSON.stringify(s.drawn), JSON.stringify(room.prizeSummary()));
  }

  /** Rooms touched in the last 24 h, with their players and current cards. */
  loadRooms() {
    const since = Date.now() - 24 * 3600 * 1000;
    return this.q.rooms.all(since).map((r) => ({
      code: r.code,
      hostToken: r.host_token,
      data: JSON.parse(r.data),
      players: this.q.playersOf.all(r.code).map((p) => {
        const data = JSON.parse(p.data);
        const cards = this.q.cardsOf.all(r.code, p.id, data.deal ?? 0)
          .map((c) => ({ id: c.id, grid: JSON.parse(c.grid), numbers: JSON.parse(c.numbers) }));
        return { id: p.id, token: p.token, name: p.name, avatar: p.avatar, ...data, cards };
      }),
    }));
  }
}
