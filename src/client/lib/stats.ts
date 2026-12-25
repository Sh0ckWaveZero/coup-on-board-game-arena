import type { RoleId } from "../../shared/engine";

const STATS_KEY = "court-player-stats-v1";

export interface MatchStatEntry {
  id: string;
  ts: number;
  mode: "classic" | "reformation";
  channel: "solo" | "online";
  won: boolean;
  players: number;
  turns: number;
  winnerName: string;
}

export interface PlayerStats {
  gamesPlayed: number;
  wins: number;
  soloGames: number;
  soloWins: number;
  onlineGames: number;
  onlineWins: number;
  reformationWins: number;
  challengesMade: number;
  challengesWon: number;
  bluffsAttempted: number;
  bluffsSurvived: number;
  blocksMade: number;
  coupsLaunched: number;
  roleClaims: Record<RoleId, number>;
  recent: MatchStatEntry[];
  recordedMatchIds: string[];
}

export interface MatchDelta {
  challengesMade: number;
  challengesWon: number;
  bluffsAttempted: number;
  bluffsSurvived: number;
  blocksMade: number;
  coupsLaunched: number;
  roleClaims: Partial<Record<RoleId, number>>;
}

export function createEmptyRoleClaims(): Record<RoleId, number> {
  return { duke: 0, assassin: 0, captain: 0, ambassador: 0, inquisitor: 0, contessa: 0 };
}

export function createEmptyStats(): PlayerStats {
  return {
    gamesPlayed: 0,
    wins: 0,
    soloGames: 0,
    soloWins: 0,
    onlineGames: 0,
    onlineWins: 0,
    reformationWins: 0,
    challengesMade: 0,
    challengesWon: 0,
    bluffsAttempted: 0,
    bluffsSurvived: 0,
    blocksMade: 0,
    coupsLaunched: 0,
    roleClaims: createEmptyRoleClaims(),
    recent: [],
    recordedMatchIds: [],
  };
}

export function loadPlayerStats(): PlayerStats {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (!raw) return createEmptyStats();
    const parsed = JSON.parse(raw) as Partial<PlayerStats>;
    const empty = createEmptyStats();
    return {
      ...empty,
      ...parsed,
      roleClaims: { ...empty.roleClaims, ...(parsed.roleClaims ?? {}) },
      recent: Array.isArray(parsed.recent) ? parsed.recent.slice(0, 10) : [],
      recordedMatchIds: Array.isArray(parsed.recordedMatchIds) ? parsed.recordedMatchIds.map(String).slice(0, 50) : [],
    };
  } catch {
    return createEmptyStats();
  }
}

export function savePlayerStats(stats: PlayerStats): void {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    /* Storage optional */
  }
}

export function recordFinishedMatch(
  current: PlayerStats,
  entry: Omit<MatchStatEntry, "id" | "ts">,
  delta: MatchDelta,
  matchId?: string,
): PlayerStats {
  if (matchId && current.recordedMatchIds.includes(matchId)) {
    return current;
  }
  const nextClaims = { ...current.roleClaims };
  for (const [role, count] of Object.entries(delta.roleClaims) as [RoleId, number][]) {
    if (count > 0) nextClaims[role] = (nextClaims[role] ?? 0) + count;
  }
  const entryId = matchId || `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const recordedMatchIds = matchId ? [matchId, ...current.recordedMatchIds].slice(0, 50) : current.recordedMatchIds;
  const next: PlayerStats = {
    gamesPlayed: current.gamesPlayed + 1,
    wins: current.wins + (entry.won ? 1 : 0),
    soloGames: current.soloGames + (entry.channel === "solo" ? 1 : 0),
    soloWins: current.soloWins + (entry.channel === "solo" && entry.won ? 1 : 0),
    onlineGames: current.onlineGames + (entry.channel === "online" ? 1 : 0),
    onlineWins: current.onlineWins + (entry.channel === "online" && entry.won ? 1 : 0),
    reformationWins: current.reformationWins + (entry.mode === "reformation" && entry.won ? 1 : 0),
    challengesMade: current.challengesMade + delta.challengesMade,
    challengesWon: current.challengesWon + delta.challengesWon,
    bluffsAttempted: current.bluffsAttempted + delta.bluffsAttempted,
    bluffsSurvived: current.bluffsSurvived + delta.bluffsSurvived,
    blocksMade: current.blocksMade + delta.blocksMade,
    coupsLaunched: current.coupsLaunched + delta.coupsLaunched,
    roleClaims: nextClaims,
    recent: [{ ...entry, id: entryId, ts: Date.now() }, ...current.recent].slice(0, 10),
    recordedMatchIds,
  };
  savePlayerStats(next);
  return next;
}

export function resetPlayerStats(): PlayerStats {
  const empty = createEmptyStats();
  savePlayerStats(empty);
  return empty;
}
