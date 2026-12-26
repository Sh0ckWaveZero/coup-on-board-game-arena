import type { BotDifficulty } from "../../shared/engine";
import type { Flair } from "../../shared/rewards";
import type { MediaPlayerInfo } from "../features/media/MediaStrip";

/** The player's id in a solo game. */
export const LOCAL_ID = "you";

export type ScreenMode = "setup" | "lobby" | "game";
export type SetupTab = "solo" | "create" | "join";

export interface LobbyData {
  roomId: string;
  hostId: string;
  isPublic?: boolean;
  botDifficulty?: BotDifficulty;
  livekitEnabled: boolean;
  turnTimeoutSec?: number;
  reformation?: boolean;
  roundNumber?: number;
  scores?: Record<string, number>;
  history?: MatchRecord[];
  chat?: ChatEntry[];
  spectators?: { id: string; name: string }[];
  players: (MediaPlayerInfo & { isHost: boolean; isBot?: boolean; wins?: number; flair?: Flair })[];
}

export interface RosterPlayer {
  id: string;
  name: string;
  /** Only signed-in members have one. */
  flair?: Flair;
}

export interface PublicRoomSummary {
  roomId: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  spectatorCount: number;
  reformation: boolean;
  botDifficulty: BotDifficulty;
  status: "lobby" | "playing" | "finished";
  turnNumber: number;
}

export interface ChatEntry {
  id: string;
  playerId: string;
  playerName: string;
  text: string;
  ts: number;
  isSpectator?: boolean;
}

export interface MatchRecord {
  round: number;
  mode: "classic" | "reformation";
  winnerName: string;
  turns: number;
  players: number;
  ts: number;
}

export function appBasePath(): string {
  const path = location.pathname || "/";
  return path.endsWith("/") ? path : path.replace(/\/[^/]*$/, "/");
}
