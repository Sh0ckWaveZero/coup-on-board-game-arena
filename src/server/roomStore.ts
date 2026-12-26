import { Database } from "bun:sqlite";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import type { BotDifficulty, GameState } from "../shared/engine";
import type { ShuffleBag } from "../shared/shuffle";

export interface PersistedPlayer {
  userId?: string;
  id: string;
  name: string;
  isBot: boolean;
  afkStrikes: number;
  autoBot: boolean;
  wins: number;
  left?: boolean;
  sessionToken?: string;
}

export interface PersistedRoomSnapshot {
  matchId?: string;
  id: string;
  hostId: string;
  isPublic: boolean;
  botDifficulty: BotDifficulty;
  reformation: boolean;
  roundNumber: number;
  scoredRound: boolean;
  turnTimeoutSec: number | null;
  turnDeadline: number | null;
  lastActivity: number;
  conferenceRoomName: string;
  players: PersistedPlayer[];
  game: GameState | null;
  chat: {
    id: string;
    playerId: string;
    playerName: string;
    text: string;
    ts: number;
    isSpectator?: boolean;
  }[];
  history: {
    round: number;
    mode: "classic" | "reformation";
    winnerName: string;
    turns: number;
    players: number;
    ts: number;
  }[];
  /** Absent in rooms saved before it existed. */
  shuffleBag?: ShuffleBag;
}

function resolveDbPath(): string | null {
  const configured = process.env.ROOMS_DB_PATH?.trim();
  if (configured === "off" || configured === "disabled") return null;
  if (configured) {
    if (configured === ":memory:") return configured;
    try {
      mkdirSync(resolve(configured, ".."), { recursive: true });
      return configured;
    } catch (err) {
      // An explicit path is the operator's choice, so do not silently move rooms elsewhere; run without persistence.
      console.warn(`Room persistence disabled (cannot create the folder for ROOMS_DB_PATH=${configured}):`, err instanceof Error ? err.message : err);
      return null;
    }
  }
  const defaultDir = process.env.DATA_DIR?.trim()
    ? resolve(process.env.DATA_DIR.trim())
    : existsSync("/app/data")
      ? "/app/data"
      : resolve(process.cwd(), "data");
  try {
    mkdirSync(defaultDir, { recursive: true });
    return resolve(defaultDir, "rooms.sqlite");
  } catch {
    try {
      mkdirSync("/tmp/coup-data", { recursive: true });
      return "/tmp/coup-data/rooms.sqlite";
    } catch {
      return null;
    }
  }
}

export class RoomStore {
  private db: Database | null = null;
  private upsertStmt: ReturnType<Database["prepare"]> | null = null;
  private deleteStmt: ReturnType<Database["prepare"]> | null = null;
  private selectAllStmt: ReturnType<Database["prepare"]> | null = null;
  private pruneStmt: ReturnType<Database["prepare"]> | null = null;

  constructor() {
    const dbPath = resolveDbPath();
    if (!dbPath) return;
    try {
      const db = new Database(dbPath, { create: true });
      if (dbPath !== ":memory:") {
        db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
      }
      db.exec(`
        CREATE TABLE IF NOT EXISTS pending_results (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS rooms (
          id TEXT PRIMARY KEY,
          payload TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );
      `);
      this.db = db;
      this.upsertStmt = db.prepare(
        "INSERT INTO rooms (id, payload, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at",
      );
      this.deleteStmt = db.prepare("DELETE FROM rooms WHERE id = ?1");
      this.selectAllStmt = db.prepare("SELECT payload FROM rooms");
      this.pruneStmt = db.prepare("DELETE FROM rooms WHERE updated_at < ?1");
    } catch (err) {
      console.warn("Room persistence disabled (SQLite open failed):", err instanceof Error ? err.message : err);
      this.db = null;
    }
  }

  queueResult(id: string, payload: string) {
    this.db?.query("INSERT OR IGNORE INTO pending_results VALUES (?, ?)").run(id, payload);
  }

  pendingResults() {
    return this.db?.query<{payload:string}, []>("SELECT payload FROM pending_results ORDER BY rowid LIMIT 100").all() ?? [];
  }

  acknowledgeResult(id: string) {
    this.db?.query("DELETE FROM pending_results WHERE id=?").run(id);
  }

  save(snapshot: PersistedRoomSnapshot): void {
    if (!this.upsertStmt) return;
    try {
      this.upsertStmt.run(snapshot.id, JSON.stringify(snapshot), snapshot.lastActivity);
    } catch (err) {
      console.warn("Failed to persist room", snapshot.id, err);
    }
  }

  remove(roomId: string): void {
    if (!this.deleteStmt) return;
    try {
      this.deleteStmt.run(roomId);
    } catch {}
  }

  loadValid(maxIdleMs: number): PersistedRoomSnapshot[] {
    if (!this.selectAllStmt || !this.pruneStmt) return [];
    const cutoff = Date.now() - maxIdleMs;
    try {
      this.pruneStmt.run(cutoff);
      const rows = this.selectAllStmt.all() as { payload: string }[];
      const result: PersistedRoomSnapshot[] = [];
      for (const row of rows) {
        try {
          const parsed = JSON.parse(row.payload) as PersistedRoomSnapshot;
          if (parsed && typeof parsed.id === "string" && Array.isArray(parsed.players)) {
            result.push(parsed);
          }
        } catch {}
      }
      return result;
    } catch {
      return [];
    }
  }

  close(): void {
    if (!this.db) return;
    try { this.db.close(); } catch {}
    this.db = null;
    this.upsertStmt = null;
    this.deleteStmt = null;
    this.selectAllStmt = null;
    this.pruneStmt = null;
  }
}
