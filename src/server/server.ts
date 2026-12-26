import {enabled,invalidSessions,identify,loadFlair,membership,recordMatch,type Identity} from "./members";
import { existsSync } from "node:fs";
import { dirname, extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { Server, ServerWebSocket } from "bun";
import {
  answerChallenge,
  canTargetPlayer,
  chooseInfluence,
  chooseStartingFaction,
  completeExamine,
  completeExchange,
  createGame,
  shuffleSeats,
  respondBlock,
  respondChallenge,
  respondEmbezzle,
  submitAction,
  viewGameForPlayer,
  type BotDifficulty,
  type GameState,
} from "../shared/engine";
import {
  botChooseAction,
  botChooseBlock,
  botChooseEmbezzleResponse,
  botChooseExamine,
  botChooseExchange,
  botChooseLoss,
  botChooseProof,
  botChooseStartingFaction,
  botShouldChallenge,
} from "../shared/bot";
import { isLiveKitEnabled, RoomConference } from "./livekit";
import { drawShuffle, parseShuffleBag, parseShuffleChoice, type ShuffleBag } from "../shared/shuffle";
import type { Flair } from "../shared/rewards";
import { RoomStore, type PersistedRoomSnapshot } from "./roomStore";

interface SocketData {
  identity?: Identity;
  roomId: string | null;
  playerId: string | null;
  isSpectator?: boolean;
  /** Client address taken at upgrade; identifies a code joiner across reconnects. */
  address?: string;
  pendingJoin?: { roomId: string; requestId: string } | null;
}

/** Someone waiting to be let into a room that has a game. Never persisted. */
interface JoinRequest {
  id: string;
  name: string;
  socket: ServerWebSocket<SocketData>;
  /** Set when the requester is already watching as a spectator. */
  spectatorId: string | null;
  /** True while the game is still being played: players are asked only once it finishes. */
  waiting: boolean;
  /** Expires the wait while the game is still being played; cleared once players are asked. */
  timer: ReturnType<typeof setTimeout> | null;
}

interface SpectatorClient {
  id: string;
  name: string;
  socket: ServerWebSocket<SocketData>;
}

interface RoomPlayer {
  userId?: string;
  /** Read from the member's profile, never from the client. Not persisted: a resume reads it again. */
  flair?: Flair;
  id: string;
  name: string;
  isBot: boolean;
  socket: ServerWebSocket<SocketData> | null;
  media: { audioOn: boolean; videoOn: boolean };
  afkStrikes: number;
  autoBot: boolean;
  wins: number;
  left?: boolean;
  disconnectTimer?: ReturnType<typeof setTimeout> | null;
  /** Secret that proves ownership of this seat on resume. Sent only to the seat's own socket; player ids are public. */
  sessionToken?: string;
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

interface RoomRecord {
  matchId?: string;
  id: string;
  hostId: string;
  isPublic: boolean;
  botDifficulty: BotDifficulty;
  players: RoomPlayer[];
  spectators: SpectatorClient[];
  joinRequests: Map<string, JoinRequest>;
  /** Requester key to the time it may ask again. Never persisted. */
  joinCooldowns: Map<string, number>;
  game: GameState | null;
  conference: RoomConference;
  turnTimer: ReturnType<typeof setTimeout> | null;
  turnDeadline: number | null;
  turnTimeoutSec: number | null;
  reformation: boolean;
  roundNumber: number;
  scoredRound: boolean;
  chat: ChatEntry[];
  history: MatchRecord[];
  shuffleBag: ShuffleBag;
  lastActivity: number;
}

const BOT_POOL = ["Morrow", "Vela", "Rook", "Sable", "Orrin", "Nyx", "Corvin", "Iris", "Vale"];
const ALLOWED_REACTIONS = new Set(["🤔", "😂", "😱", "🔥", "👏", "💀"]);
const ROOM_IDLE_MS = 10 * 60_000;
const DISCONNECT_GRACE_MS = Number(process.env.DISCONNECT_GRACE_MS || 6_000);
const RESTART_GRACE_MS = Math.max(DISCONNECT_GRACE_MS, Number(process.env.RESTART_GRACE_MS || 25_000));

const AFK_ACTION_MS = Number(process.env.AFK_ACTION_MS || 45_000);
const AFK_RESPONSE_MS = Number(process.env.AFK_RESPONSE_MS || 27_000);
const AFK_CHOICE_MS = Number(process.env.AFK_CHOICE_MS || 36_000);
const AFK_AUTOBOT_DELAY_MS = Number(process.env.AFK_AUTOBOT_DELAY_MS || 900);
const AFK_MAX_STRIKES = Number(process.env.AFK_MAX_STRIKES || 2);
const JOIN_WAIT_TIMEOUT_MS = Number(process.env.JOIN_WAIT_TIMEOUT_MS || 30 * 60_000);
const JOIN_COOLDOWN_MS = Number(process.env.JOIN_COOLDOWN_MS || 30_000);
const MAX_JOIN_REQUESTS = 10;

const here = fileURLToPath(new URL(".", import.meta.url));
const execDir = dirname(process.execPath);
const root = process.env.DIST_DIR
  ? resolve(process.env.DIST_DIR)
  : [
      resolve(process.cwd(), "dist"),
      resolve(execDir, "dist"),
      resolve(here, "dist"),
      resolve(here, "../dist"),
      resolve(here, "../../dist"),
    ].find((candidate) => existsSync(resolve(candidate, "index.html"))) ?? resolve(here, "../../dist");
const rawBasePath = (process.env.BASE_PATH ?? "/coup").trim();
const basePath = rawBasePath && rawBasePath !== "/" ? `/${rawBasePath.replace(/^\/+|\/+$/g, "")}` : "";
const rooms = new Map<string, RoomRecord>();
const roomStore = new RoomStore();
type PendingResult = Parameters<typeof recordMatch>;
const pending = new Map<string, PendingResult>();
let flushing = false;
async function flushResults() {
  if (flushing || !enabled) return;
  flushing = true;
  try {
    for (const row of roomStore.pendingResults()) {
      const entry: PendingResult = JSON.parse(row.payload);
      pending.set(entry[0], entry);
    }
    const batch = [...pending].slice(0, 20);
    const writes = await Promise.allSettled(batch.map(async ([id, entry]) => {
      await recordMatch(...entry);
      roomStore.acknowledgeResult(id);
      pending.delete(id);
      for (const { userId } of entry[2]) if (userId) void refreshFlair(userId);
    }));
    const failed = writes.find(write => write.status === "rejected");
    if (failed) throw failed.reason;
  } catch (error) {
    console.warn("Will retry pending match results", error);
  } finally {
    flushing = false;
  }
}
if (enabled) {
  void flushResults();
  setInterval(() => void flushResults(), 15000).unref();
}
const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

const contentTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
  ".mp3": "audio/mpeg",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".woff2": "font/woff2",
};

function generateRoomCode(): string {
  let code = "";
  do {
    code = Array.from({ length: 5 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
  } while (rooms.has(code));
  return code;
}

function safeSend(socket: ServerWebSocket<SocketData> | null, message: unknown): void {
  if (socket && socket.readyState === 1) socket.send(JSON.stringify(message));
}

function roomFor(socket: ServerWebSocket<SocketData>): RoomRecord | null {
  return socket.data.roomId ? (rooms.get(socket.data.roomId) ?? null) : null;
}

function scoresMap(room: RoomRecord): Record<string, number> {
  return Object.fromEntries(room.players.map((p) => [p.id, p.wins]));
}

function toSnapshot(room: RoomRecord): PersistedRoomSnapshot {
  return {
    matchId: room.matchId,
    id: room.id,
    hostId: room.hostId,
    isPublic: room.isPublic,
    botDifficulty: room.botDifficulty,
    reformation: room.reformation,
    roundNumber: room.roundNumber,
    scoredRound: room.scoredRound,
    turnTimeoutSec: room.turnTimeoutSec,
    turnDeadline: room.turnDeadline,
    lastActivity: room.lastActivity,
    conferenceRoomName: room.conference.roomName,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      isBot: p.isBot,
      afkStrikes: p.afkStrikes,
      autoBot: p.autoBot,
      wins: p.wins,
      left: p.left,
      userId: p.userId,
      sessionToken: p.sessionToken,
    })),
    game: room.game,
    chat: room.chat,
    history: room.history,
    shuffleBag: room.shuffleBag,
  };
}

function persistRoom(room: RoomRecord): void {
  if (!rooms.has(room.id)) return;
  roomStore.save(toSnapshot(room));
}

function restorePersistedRooms(): void {
  const snapshots = roomStore.loadValid(ROOM_IDLE_MS);
  for (const snap of snapshots) {
    if (rooms.has(snap.id)) continue;
    const room: RoomRecord = {
      matchId: snap.matchId,
      id: snap.id,
      hostId: snap.hostId,
      isPublic: Boolean(snap.isPublic),
      botDifficulty: snap.botDifficulty === "hard" ? "hard" : "normal",
      players: snap.players.map((p) => ({
        id: p.id,
        name: p.name,
        isBot: Boolean(p.isBot),
        socket: null,
        media: { audioOn: false, videoOn: false },
        afkStrikes: Number(p.afkStrikes || 0),
        autoBot: Boolean(p.autoBot),
        wins: Number(p.wins || 0),
        left: Boolean(p.left),
        disconnectTimer: null,
        userId: p.userId,
        sessionToken: typeof p.sessionToken === "string" ? p.sessionToken : undefined,
      })),
      spectators: [],
      joinRequests: new Map(),
      joinCooldowns: new Map(),
      game: snap.game ?? null,
      conference: new RoomConference(snap.id, snap.conferenceRoomName),
      turnTimer: null,
      turnDeadline: snap.turnDeadline ?? null,
      turnTimeoutSec: snap.turnTimeoutSec ?? null,
      reformation: Boolean(snap.reformation),
      roundNumber: Number(snap.roundNumber || 1),
      scoredRound: Boolean(snap.scoredRound),
      chat: Array.isArray(snap.chat) ? snap.chat.slice(-40) : [],
      history: Array.isArray(snap.history) ? snap.history.slice(0, 30) : [],
      shuffleBag: parseShuffleBag(snap.shuffleBag),
      lastActivity: Number(snap.lastActivity || Date.now()),
    };
    const hasHumans = room.players.some((p) => !p.isBot && !p.left);
    if (!hasHumans) {
      roomStore.remove(room.id);
      continue;
    }
    rooms.set(room.id, room);
    for (const player of room.players) {
      if (player.isBot || player.left) continue;
      player.disconnectTimer = setTimeout(() => {
        player.disconnectTimer = null;
        if (!rooms.has(room.id) || player.socket) return;
        departPlayer(room, player, false);
      }, RESTART_GRACE_MS);
    }
    if (room.game && room.game.phase !== "finished") {
      scheduleTurnTimer(room);
    }
  }
}

function broadcastRoom(room: RoomRecord, message: unknown): void {
  for (const player of room.players) safeSend(player.socket, message);
  for (const spec of room.spectators) safeSend(spec.socket, message);
}

function emitLobby(room: RoomRecord): void {
  persistRoom(room);
  const message = {
    type: "lobby",
    roomId: room.id,
    hostId: room.hostId,
    isPublic: room.isPublic,
    botDifficulty: room.botDifficulty,
    livekitEnabled: isLiveKitEnabled(),
    turnTimeoutSec: room.turnTimeoutSec ?? 45,
    reformation: room.reformation,
    roundNumber: room.roundNumber,
    scores: scoresMap(room),
    history: room.history,
    chat: room.chat,
    spectators: room.spectators.map((s) => ({ id: s.id, name: s.name })),
    players: room.players.map((player) => ({
      id: player.id,
      name: player.name,
      isHost: player.id === room.hostId,
      isBot: player.isBot,
      connected: player.isBot || Boolean(player.socket),
      wins: player.wins,
      media: player.media,
      flair: player.flair,
    })),
  };
  broadcastRoom(room, message);
}

function emitRoomRoster(room: RoomRecord): void {
  const message = {
    type: "roster",
    roomId: room.id,
    hostId: room.hostId,
    livekitEnabled: isLiveKitEnabled(),
    spectators: room.spectators.map((s) => ({ id: s.id, name: s.name })),
    players: room.players.map((player) => ({
      id: player.id,
      name: player.name,
      connected: Boolean(player.socket),
      media: player.media,
      flair: player.flair,
    })),
  };
  broadcastRoom(room, message);
}

/** Shows a member's current look and level at every table where they have a seat. */
async function refreshFlair(userId: string): Promise<void> {
  try {
    const flair = await loadFlair(userId);
    for (const room of rooms.values()) {
      const seats = room.players.filter((player) => player.userId === userId);
      if (!seats.length) continue;
      for (const seat of seats) seat.flair = flair;
      emitRoomRoster(room);
    }
  } catch (error) {
    console.warn("Member flair unavailable", error);
  }
}

function clearDisconnectTimer(player: RoomPlayer): void {
  if (player.disconnectTimer) {
    clearTimeout(player.disconnectTimer);
    player.disconnectTimer = null;
  }
}

function destroyRoom(room: RoomRecord): void {
  clearTurnTimer(room);
  for (const p of room.players) clearDisconnectTimer(p);
  denyAllJoinRequests(room, "The room was closed.");
  for (const s of room.spectators) {
    try { s.socket.close(1000, "Room closed"); } catch {}
  }
  room.spectators = [];
  room.conference.close();
  rooms.delete(room.id);
  roomStore.remove(room.id);
}

function promoteNextHost(room: RoomRecord): void {
  const current = room.players.find((p) => p.id === room.hostId);
  if (current && !current.isBot && !current.left && (current.socket || current.disconnectTimer)) {
    return;
  }
  const nextHost =
    room.players.find((p) => !p.isBot && !p.left && p.socket && p.socket.readyState === 1) ??
    room.players.find((p) => !p.isBot && !p.left && Boolean(p.socket)) ??
    room.players.find((p) => !p.isBot && !p.left);
  if (nextHost) room.hostId = nextHost.id;
}

/** Bots and the humans who are still here or may reconnect. */
function remainingPlayers(room: RoomRecord): RoomPlayer[] {
  return room.players.filter((p) => p.isBot || (!p.left && (Boolean(p.socket) || Boolean(p.disconnectTimer))));
}

/** Clears a finished game, so the room takes joiners, bots and settings again before its next round. */
function returnToLobby(room: RoomRecord): void {
  room.players = remainingPlayers(room);
  promoteNextHost(room);
  // The lobby is open to anyone with the code, so nobody needs to keep waiting for approval.
  for (const request of [...room.joinRequests.values()]) approveJoinRequest(room, request);
  clearTurnTimer(room);
  room.game = null;
  room.roundNumber += 1;
  room.lastActivity = Date.now();
  emitLobby(room);
}

function departPlayer(room: RoomRecord, player: RoomPlayer, explicit: boolean): void {
  clearDisconnectTimer(player);
  room.conference.drop(player.id);
  player.media = { audioOn: false, videoOn: false };
  if (explicit && player.socket) {
    const sock = player.socket;
    sock.data.roomId = null;
    sock.data.playerId = null;
    player.socket = null;
  }
  if (player.socket) return;

  if (!room.game || room.game.phase === "finished") {
    room.players = room.players.filter(
      (p) => p.id !== player.id && (p.isBot || Boolean(p.socket) || (Boolean(p.disconnectTimer) && !p.left)),
    );
    const hasHumans = room.players.some((p) => !p.isBot && (Boolean(p.socket) || Boolean(p.disconnectTimer)));
    if (!hasHumans) {
      destroyRoom(room);
      return;
    }
    promoteNextHost(room);
    if (!room.game) emitLobby(room);
    else {
      emitGame(room);
      emitRoomRoster(room);
    }
    return;
  }

  player.left = true;
  player.autoBot = true;
  const hasActiveHumans = room.players.some((p) => !p.isBot && !p.left && (Boolean(p.socket) || Boolean(p.disconnectTimer)));
  if (!hasActiveHumans && explicit) {
    destroyRoom(room);
    return;
  }
  if (player.id === room.hostId) promoteNextHost(room);
  emitGame(room);
  emitRoomRoster(room);
}

function activeDecisionPlayerId(game: GameState): string | null {
  if (game.phase === "finished") return null;
  if (game.phase === "action") return game.players[game.turnIndex]?.id ?? null;
  return game.currentResponderId;
}

function clearTurnTimer(room: RoomRecord): void {
  if (room.turnTimer) {
    clearTimeout(room.turnTimer);
    room.turnTimer = null;
  }
  room.turnDeadline = null;
}

function runSafeTimeoutStep(game: GameState, playerId: string): void {
  const actor = game.players.find((p) => p.id === playerId);
  if (!actor) return;
  if (game.phase === "chooseFaction") {
    chooseStartingFaction(game, playerId, "loyalist");
  } else if (game.phase === "action") {
    if (actor.coins >= 10) {
      const target = game.players.find((p) => canTargetPlayer(game, playerId, p.id));
      if (target) submitAction(game, playerId, { id: "coup", targetId: target.id });
    } else {
      submitAction(game, playerId, { id: "income" });
    }
  } else if (game.phase === "challenge") {
    respondChallenge(game, playerId, "pass");
  } else if (game.phase === "block") {
    respondBlock(game, playerId, "allow", null);
  } else if (game.phase === "prove") {
    answerChallenge(game, playerId, "decline", null);
  } else if (game.phase === "loseInfluence") {
    const slot = actor.influence.findIndex((c) => !c.faceUp);
    chooseInfluence(game, playerId, slot >= 0 ? slot : 0);
  } else if (game.phase === "exchange") {
    completeExchange(game, playerId, null);
  } else if (game.phase === "examine") {
    completeExamine(game, playerId, "keep");
  } else if (game.phase === "embezzleResponse") {
    respondEmbezzle(game, playerId, "show");
  }
}

function runAutoBotStep(game: GameState, playerId: string): void {
  if (game.phase === "chooseFaction") {
    chooseStartingFaction(game, playerId, botChooseStartingFaction(game, playerId));
  } else if (game.phase === "action") {
    submitAction(game, playerId, botChooseAction(game, playerId));
  } else if (game.phase === "challenge") {
    respondChallenge(game, playerId, botShouldChallenge(game, playerId) ? "challenge" : "pass");
  } else if (game.phase === "block") {
    const dec = botChooseBlock(game, playerId);
    respondBlock(game, playerId, dec.choice, dec.role ?? null);
  } else if (game.phase === "prove") {
    const dec = botChooseProof(game, playerId);
    answerChallenge(game, playerId, dec.decision, dec.slotIndex ?? null);
  } else if (game.phase === "loseInfluence") {
    chooseInfluence(game, playerId, botChooseLoss(game, playerId));
  } else if (game.phase === "exchange") {
    completeExchange(game, playerId, botChooseExchange(game, playerId));
  } else if (game.phase === "examine") {
    completeExamine(game, playerId, botChooseExamine(game, playerId));
  } else if (game.phase === "embezzleResponse") {
    respondEmbezzle(game, playerId, botChooseEmbezzleResponse(game, playerId));
  }
}

function phaseTimeoutMs(room: RoomRecord, phase: GameState["phase"]): number {
  if (room.turnTimeoutSec !== null) {
    if (room.turnTimeoutSec <= 0) return 0;
    const base = room.turnTimeoutSec;
    if (phase === "action") return base * 1000;
    if (phase === "challenge" || phase === "block") return Math.max(10, Math.round(base * 0.6)) * 1000;
    return Math.max(12, Math.round(base * 0.8)) * 1000;
  }
  if (phase === "action") return AFK_ACTION_MS;
  if (phase === "challenge" || phase === "block") return AFK_RESPONSE_MS;
  return AFK_CHOICE_MS;
}

function scheduleTurnTimer(room: RoomRecord): void {
  clearTurnTimer(room);
  const game = room.game;
  if (!game || game.phase === "finished") return;
  const actorId = activeDecisionPlayerId(game);
  if (!actorId) return;
  const roomPlayer = room.players.find((p) => p.id === actorId);
  if (!roomPlayer) return;

  const isBotControlled = roomPlayer.isBot || roomPlayer.autoBot;
  const baseDelay = isBotControlled ? AFK_AUTOBOT_DELAY_MS : phaseTimeoutMs(room, game.phase);
  if (baseDelay <= 0) return;
  const dealBuffer = !isBotControlled && game.phase === "chooseFaction" && baseDelay >= 5_000 ? 10_000 : 0;
  const delay = baseDelay + dealBuffer;
  room.turnDeadline = Date.now() + delay;

  room.turnTimer = setTimeout(() => {
    room.turnTimer = null;
    if (!room.game || room.game.phase === "finished") return;
    if (activeDecisionPlayerId(room.game) !== actorId) return;
    try {
      if (roomPlayer.isBot || roomPlayer.autoBot) {
        try {
          runAutoBotStep(room.game, actorId);
        } catch (botErr) {
          console.warn(`Auto-bot step failed in room ${room.id} (${room.game.phase}):`, botErr);
          runSafeTimeoutStep(room.game, actorId);
        }
      } else {
        roomPlayer.afkStrikes += 1;
        if (roomPlayer.afkStrikes >= AFK_MAX_STRIKES) {
          roomPlayer.autoBot = true;
        }
        runSafeTimeoutStep(room.game, actorId);
      }
      emitGame(room);
    } catch (err) {
      console.warn(`Turn timeout step failed in room ${room.id} (${room.game.phase}):`, err);
      emitGame(room);
    }
  }, delay);
}

function afkIdList(room: RoomRecord): string[] {
  return room.players.filter((p) => !p.isBot && p.autoBot).map((p) => p.id);
}

function emitGame(room: RoomRecord): void {
  if (!room.game) return;
  room.lastActivity = Date.now();
  if (room.game.phase === "finished" && room.game.winnerId && !room.scoredRound) {
    room.scoredRound = true;
    if (room.matchId && enabled) {
      const seated = room.players
        .filter(p => p.userId && room.game?.players.some(g => g.id === p.id))
        .map(({ id, userId }) => ({ id, userId }));
      if (seated.length) {
        const result: PendingResult = [room.matchId, room.reformation ? "reformation" : "classic", seated, room.game.winnerId, Date.now()];
        pending.set(room.matchId, result);
        try {
          roomStore.queueResult(room.matchId, JSON.stringify(result));
        } catch (error) {
          console.warn("Result queued in memory only", error);
        }
        void flushResults();
      }
    }
    const winner = room.players.find((p) => p.id === room.game!.winnerId);
    if (winner) {
      winner.wins += 1;
      room.history.unshift({
        round: room.roundNumber,
        mode: room.game.reformation ? "reformation" : "classic",
        winnerName: winner.name,
        turns: room.game.turnNumber,
        players: room.players.length,
        ts: Date.now(),
      });
      if (room.history.length > 30) room.history.pop();
    }
  }
  scheduleTurnTimer(room);
  persistRoom(room);
  const afkIds = afkIdList(room);
  const scores = scoresMap(room);
  const isFinished = room.game.phase === "finished";
  const spectatorCount = room.spectators.length;
  const turnRemainingMs = room.turnDeadline !== null ? Math.max(0, room.turnDeadline - Date.now()) : null;
  for (const player of room.players) {
    const payload: Record<string, unknown> = {
      type: "state",
      state: viewGameForPlayer(room.game, player.id),
      turnDeadline: room.turnDeadline,
      turnRemainingMs,
      afkIds,
      scores,
      roundNumber: room.roundNumber,
      hostId: room.hostId,
      spectatorCount,
    };
    if (isFinished) payload.history = room.history;
    safeSend(player.socket, payload);
  }
  for (const spec of room.spectators) {
    const payload: Record<string, unknown> = {
      type: "state",
      state: viewGameForPlayer(room.game, spec.id),
      turnDeadline: room.turnDeadline,
      turnRemainingMs,
      afkIds,
      scores,
      roundNumber: room.roundNumber,
      hostId: room.hostId,
      spectatorCount,
    };
    if (isFinished) payload.history = room.history;
    safeSend(spec.socket, payload);
  }
  // Every way a game can end passes through here. After the state, so players see the result before the request.
  if (isFinished) {
    for (const request of [...room.joinRequests.values()]) {
      if (request.waiting) askPlayers(room, request);
    }
  }
}

function sendError(socket: ServerWebSocket<SocketData>, message: string): void {
  safeSend(socket, { type: "error", message });
}

function attachPlayer(socket: ServerWebSocket<SocketData>, room: RoomRecord, player: RoomPlayer): void {
  player.userId ??= socket.data.identity?.id;
  clearDisconnectTimer(player);
  player.left = false;
  socket.data.roomId = room.id;
  socket.data.playerId = player.id;
  player.socket = socket;
  promoteNextHost(room);
  safeSend(socket, {
    type: "joined",
    roomId: room.id,
    playerId: player.id,
    sessionToken: player.sessionToken,
    isHost: player.id === room.hostId,
    isSpectator: false,
    livekitEnabled: isLiveKitEnabled(),
  });
  if (room.game) {
    persistRoom(room);
    safeSend(socket, {
      type: "state",
      state: viewGameForPlayer(room.game, player.id),
      turnDeadline: room.turnDeadline,
      turnRemainingMs: room.turnDeadline !== null ? Math.max(0, room.turnDeadline - Date.now()) : null,
      afkIds: afkIdList(room),
      scores: scoresMap(room),
      roundNumber: room.roundNumber,
      hostId: room.hostId,
      spectatorCount: room.spectators.length,
      history: room.history,
      chat: room.chat,
    });
  } else emitLobby(room);
  emitRoomRoster(room);
  if (player.userId) void refreshFlair(player.userId);
  for (const request of room.joinRequests.values()) {
    if (!request.waiting) safeSend(socket, joinRequestMessage(request));
  }

  if (isLiveKitEnabled()) {
    void room.conference
      .createTicket(player.id, player.name)
      .then((ticket) => {
        if (ticket && player.socket === socket) {
          safeSend(socket, { type: "livekit-ticket", url: ticket.url, token: ticket.token });
        }
      })
      .catch((err) => {
        console.warn("LiveKit createTicket failed:", err);
        if (player.socket === socket) sendError(socket, "Unable to connect to LiveKit media server.");
      });
  }
}

function attachSpectator(socket: ServerWebSocket<SocketData>, room: RoomRecord, spec: SpectatorClient): void {
  socket.data.roomId = room.id;
  socket.data.playerId = spec.id;
  socket.data.isSpectator = true;
  safeSend(socket, {
    type: "joined",
    roomId: room.id,
    playerId: spec.id,
    isHost: false,
    isSpectator: true,
    livekitEnabled: isLiveKitEnabled(),
  });
  if (room.game) {
    safeSend(socket, {
      type: "state",
      state: viewGameForPlayer(room.game, spec.id),
      turnDeadline: room.turnDeadline,
      turnRemainingMs: room.turnDeadline !== null ? Math.max(0, room.turnDeadline - Date.now()) : null,
      afkIds: afkIdList(room),
      scores: scoresMap(room),
      roundNumber: room.roundNumber,
      hostId: room.hostId,
      spectatorCount: room.spectators.length,
      history: room.history,
      chat: room.chat,
    });
  } else emitLobby(room);
  emitRoomRoster(room);
}

function seatPlayer(room: RoomRecord, socket: ServerWebSocket<SocketData>, name: string): void {
  if (socket.data.identity && room.players.some(p=>p.userId===socket.data.identity?.id)) return sendError(socket,"Resume your existing seat.");
  const player: RoomPlayer = {
    id: crypto.randomUUID(),
    name,
    isBot: false,
    sessionToken: crypto.randomUUID(),
    socket,
    media: { audioOn: false, videoOn: false },
    afkStrikes: 0,
    autoBot: false,
    wins: 0,
  };
  room.lastActivity = Date.now();
  room.players.push(player);
  attachPlayer(socket, room, player);
}

/** A finished game stays in place, so the others keep their match summary; the next start/rematch seats the newcomer. */
function seatSpectator(room: RoomRecord, spectator: SpectatorClient): void {
  room.spectators = room.spectators.filter((s) => s.id !== spectator.id);
  spectator.socket.data.isSpectator = false;
  seatPlayer(room, spectator.socket, spectator.name);
}

function joinRequestMessage(request: JoinRequest) {
  return { type: "join-request", requestId: request.id, name: request.name };
}

function sendJoinRequestResolved(room: RoomRecord, request: JoinRequest): void {
  for (const player of room.players) safeSend(player.socket, { type: "join-request-resolved", requestId: request.id });
}

/** Removes a pending request and closes its popup for the players. False if it was already resolved. */
function closeJoinRequest(room: RoomRecord, request: JoinRequest): boolean {
  if (!room.joinRequests.delete(request.id)) return false;
  if (request.timer) {
    clearTimeout(request.timer);
    request.timer = null;
  }
  request.socket.data.pendingJoin = null;
  sendJoinRequestResolved(room, request);
  return true;
}

function denyJoinRequest(room: RoomRecord, request: JoinRequest, reason: string): void {
  if (closeJoinRequest(room, request)) safeSend(request.socket, { type: "join-denied", requestId: request.id, message: reason });
}

function denyAllJoinRequests(room: RoomRecord, reason: string): void {
  for (const request of [...room.joinRequests.values()]) denyJoinRequest(room, request, reason);
}

function joinCooldownKeys(socket: ServerWebSocket<SocketData>, spectatorId: string | null): string[] {
  const keys: string[] = [];
  if (socket.data.address) keys.push(`address:${socket.data.address}`);
  if (spectatorId) keys.push(`spectator:${spectatorId}`);
  return keys;
}

function startJoinCooldown(room: RoomRecord, request: JoinRequest): void {
  for (const key of joinCooldownKeys(request.socket, request.spectatorId)) room.joinCooldowns.set(key, Date.now() + JOIN_COOLDOWN_MS);
}

function joinCooldownRemainingMs(room: RoomRecord, socket: ServerWebSocket<SocketData>, spectatorId: string | null): number {
  const now = Date.now();
  for (const [key, expiresAt] of room.joinCooldowns) {
    if (expiresAt <= now) room.joinCooldowns.delete(key);
  }
  return Math.max(0, ...joinCooldownKeys(socket, spectatorId).map((key) => (room.joinCooldowns.get(key) ?? now) - now));
}

function cancelJoinRequest(socket: ServerWebSocket<SocketData>): void {
  const pending = socket.data.pendingJoin;
  if (!pending) return;
  const room = rooms.get(pending.roomId);
  const request = room?.joinRequests.get(pending.requestId);
  if (!room || !request) return;
  // Only once players have seen a popup, so that asking and cancelling in a loop cannot flash it.
  if (!request.waiting) startJoinCooldown(room, request);
  closeJoinRequest(room, request);
}

function activeSeatCount(room: RoomRecord): number {
  return room.players.filter((p) => !p.left).length;
}

function approveJoinRequest(room: RoomRecord, request: JoinRequest): void {
  const spectator = room.spectators.find((s) => s.id === request.spectatorId && s.socket === request.socket);
  if (request.socket.readyState !== 1 || (request.spectatorId && !spectator)) {
    closeJoinRequest(room, request);
    return;
  }
  if (room.game?.phase !== "finished") return holdJoinRequest(room, request);
  if (activeSeatCount(room) >= 10) return denyJoinRequest(room, request, "Room is full.");
  // Close first, so the newcomer is not replayed their own request.
  closeJoinRequest(room, request);
  if (spectator) seatSpectator(room, spectator);
  else seatPlayer(room, request.socket, request.name);
}

function expireJoinRequest(room: RoomRecord, request: JoinRequest, ms: number, reason: string): void {
  if (request.timer) clearTimeout(request.timer);
  request.timer = setTimeout(() => {
    request.timer = null;
    denyJoinRequest(room, request, reason);
  }, ms);
}

function sendJoinPending(request: JoinRequest): void {
  safeSend(request.socket, { type: "join-pending", requestId: request.id, waitingForGame: request.waiting });
}

/** Parks a request until the game finishes, closing any popup it already raised. */
function holdJoinRequest(room: RoomRecord, request: JoinRequest): void {
  if (!request.waiting) sendJoinRequestResolved(room, request);
  request.waiting = true;
  expireJoinRequest(room, request, JOIN_WAIT_TIMEOUT_MS, "The game took too long. Try joining again.");
  sendJoinPending(request);
}

/** Puts a request in front of the players. Only valid once the game has finished. */
function askPlayers(room: RoomRecord, request: JoinRequest): void {
  const approvers = room.players.filter((p) => !p.isBot && p.socket?.readyState === 1);
  if (approvers.length === 0) return denyJoinRequest(room, request, "No player is online to approve the request.");
  request.waiting = false;
  if (request.timer) {
    clearTimeout(request.timer);
    request.timer = null;
  }
  sendJoinPending(request);
  for (const player of approvers) safeSend(player.socket, joinRequestMessage(request));
}

function requestJoin(room: RoomRecord, socket: ServerWebSocket<SocketData>, name: string, spectatorId: string | null): void {
  if (socket.data.pendingJoin) return sendError(socket, "A join request is already waiting.");
  if (room.joinRequests.size >= MAX_JOIN_REQUESTS) return sendError(socket, "Too many join requests are waiting. Try again shortly.");
  const id = crypto.randomUUID();
  const remaining = joinCooldownRemainingMs(room, socket, spectatorId);
  if (remaining > 0) {
    safeSend(socket, { type: "join-denied", requestId: id, message: `Please wait ${Math.ceil(remaining / 1000)}s before asking to join again.` });
    return;
  }
  const request: JoinRequest = { id, name, socket, spectatorId, waiting: true, timer: null };
  room.joinRequests.set(id, request);
  socket.data.pendingJoin = { roomId: room.id, requestId: id };
  if (room.game?.phase === "finished") askPlayers(room, request);
  else holdJoinRequest(room, request);
}

function handleInitial(socket: ServerWebSocket<SocketData>, message: Record<string, unknown>): void {
  if (message.type === "join-cancel") return cancelJoinRequest(socket);
  // A waiting socket must not attach elsewhere, or a later approval would seat it twice.
  if (socket.data.pendingJoin) return sendError(socket, "A join request is already waiting.");
  if (message.type === "create") {
    const id = generateRoomCode();
    const hostId = crypto.randomUUID();
    const room: RoomRecord = {
      id,
      hostId,
      isPublic: Boolean(message.isPublic),
      botDifficulty: message.botDifficulty === "hard" ? "hard" : "normal",
      players: [],
      spectators: [],
      joinRequests: new Map(),
      joinCooldowns: new Map(),
      game: null,
      conference: new RoomConference(id),
      turnTimer: null,
      turnDeadline: null,
      turnTimeoutSec: null,
      reformation: false,
      roundNumber: 1,
      scoredRound: false,
      chat: [],
      history: [],
      shuffleBag: parseShuffleBag(null),
      lastActivity: Date.now(),
    };
    const player: RoomPlayer = {
      id: hostId,
      name: String(socket.data.identity?.name || message.name || "Guest").trim().slice(0, 22) || "Guest",
      isBot: false,
      sessionToken: crypto.randomUUID(),
      socket,
      media: { audioOn: false, videoOn: false },
      afkStrikes: 0,
      autoBot: false,
      wins: 0,
    };
    room.players.push(player);
    rooms.set(room.id, room);
    attachPlayer(socket, room, player);
    return;
  }
  if (message.type === "join") {
    const room = rooms.get(String(message.roomId || "").toUpperCase());
    if (!room || activeSeatCount(room) >= 10) {
      sendError(socket, "Room code not found or full.");
      return;
    }
    const name = String(socket.data.identity?.name || message.name || "Guest").trim().slice(0, 22) || "Guest";
    if (room.game) requestJoin(room, socket, name, null);
    else seatPlayer(room, socket, name);
    return;
  }
  if (message.type === "spectate") {
    const room = rooms.get(String(message.roomId || "").toUpperCase());
    if (!room) {
      sendError(socket, "Room code not found or already closed.");
      return;
    }
    if (!room.isPublic) {
      sendError(socket, "This room is private. Only public rooms can be watched.");
      return;
    }
    if (room.spectators.length >= 30) {
      sendError(socket, "Spectator capacity reached.");
      return;
    }
    const spec: SpectatorClient = {
      id: `spec-${crypto.randomUUID().slice(0, 8)}`,
      name: String(message.name || "Spectator").trim().slice(0, 22) || "Spectator",
      socket,
    };
    room.lastActivity = Date.now();
    room.spectators.push(spec);
    attachSpectator(socket, room, spec);
    return;
  }
  if (message.type === "resume") {
    const room = rooms.get(String(message.roomId || "").toUpperCase());
    const token = typeof message.sessionToken === "string" ? message.sessionToken : "";
    const uid = socket.data.identity?.id;
    const ownedSeat = uid && room?.players.find(p => !p.isBot && p.userId === uid);
    const player = ownedSeat || (token && room?.players.find(p => !p.isBot && !p.userId && p.sessionToken === token));
    if (!room || !player) {
      sendError(socket, "This room session has expired. Create a new room.");
      return;
    }
    if (message.soft && player.socket && player.socket !== socket) {
      safeSend(socket, { type: "resume-declined" });
      return;
    }
    if (player.socket && player.socket !== socket) {
      player.socket.data.roomId = null;
      player.socket.data.playerId = null;
      player.socket.close(4001, "Session resumed in another tab");
    }
    attachPlayer(socket, room, player);
    return;
  }
  sendError(socket, "Create or join a room first.");
}

function handleRoomMessage(socket: ServerWebSocket<SocketData>, message: Record<string, unknown>): void {
  const room = roomFor(socket);
  if (!room) return sendError(socket, "Room session not found.");
  const spectator = socket.data.isSpectator
    ? room.spectators.find((s) => s.id === socket.data.playerId && s.socket === socket)
    : undefined;
  const player = !spectator ? room.players.find((item) => item.id === socket.data.playerId) : undefined;
  if (!spectator && (!player || player.socket !== socket)) return sendError(socket, "Room session not found.");
  try {
    room.lastActivity = Date.now();
    if (spectator) {
      if (message.type === "join-cancel") return cancelJoinRequest(socket);
      if (message.type === "leave") {
        cancelJoinRequest(socket);
        room.spectators = room.spectators.filter((s) => s.id !== spectator.id);
        socket.data.roomId = null;
        socket.data.playerId = null;
        socket.data.isSpectator = false;
        if (!room.game) emitLobby(room);
        else emitRoomRoster(room);
        try { socket.close(1000, "Left room"); } catch {}
        return;
      }
      if (message.type === "chat") {
        const text = String(message.text || "").trim().slice(0, 140);
        if (!text) return;
        const entry: ChatEntry = {
          id: crypto.randomUUID().slice(0, 8),
          playerId: spectator.id,
          playerName: spectator.name,
          text,
          ts: Date.now(),
          isSpectator: true,
        };
        room.chat.push(entry);
        if (room.chat.length > 40) room.chat.shift();
        persistRoom(room);
        broadcastRoom(room, { type: "chat", entry });
        return;
      }
      if (message.type === "reaction") {
        const emoji = String(message.emoji || "");
        if (!ALLOWED_REACTIONS.has(emoji)) return;
        broadcastRoom(room, { type: "reaction", playerId: spectator.id, playerName: spectator.name, emoji, isSpectator: true });
        return;
      }
      if (message.type === "join-as-player") {
        if (activeSeatCount(room) >= 10) throw new Error("Room is full.");
        if (room.game) requestJoin(room, socket, spectator.name, spectator.id);
        else seatSpectator(room, spectator);
        return;
      }
      throw new Error("Spectators cannot perform player actions.");
    }
    if (!player) return;
    // A cancel that lost the race against an approval.
    if (message.type === "join-cancel") return;
    if (message.type === "join-respond") {
      const request = room.joinRequests.get(String(message.requestId || "").slice(0, 64));
      // Unknown id: another player answered first, or it expired. Waiting: a rematch overtook the popup.
      if (!request || request.waiting) return;
      if (typeof message.approve !== "boolean") throw new Error("Invalid join response.");
      if (message.approve) approveJoinRequest(room, request);
      else {
        startJoinCooldown(room, request);
        denyJoinRequest(room, request, "The room declined your request to join.");
      }
      return;
    }
    if (message.type === "leave") {
      departPlayer(room, player, true);
      try { socket.close(1000, "Left room"); } catch {}
      return;
    }
    if (message.type === "chat") {
      const text = String(message.text || "").trim().slice(0, 140);
      if (!text) return;
      const entry: ChatEntry = {
        id: crypto.randomUUID().slice(0, 8),
        playerId: player.id,
        playerName: player.name,
        text,
        ts: Date.now(),
      };
      room.chat.push(entry);
      if (room.chat.length > 40) room.chat.shift();
      persistRoom(room);
      broadcastRoom(room, { type: "chat", entry });
      return;
    }
    if (message.type === "reaction") {
      const emoji = String(message.emoji || "");
      if (!ALLOWED_REACTIONS.has(emoji)) return;
      broadcastRoom(room, { type: "reaction", playerId: player.id, playerName: player.name, emoji });
      return;
    }
    if (message.type === "add-bot") {
      if (player.id !== room.hostId) throw new Error("Only the host can add bots.");
      if (room.game) throw new Error("Cannot add bots after the game has started.");
      if (room.players.length >= 10) throw new Error("Room is full.");
      const used = new Set(room.players.map((p) => p.name));
      const botName = BOT_POOL.find((n) => !used.has(n)) ?? `Bot ${room.players.length + 1}`;
      room.players.push({
        id: `bot-${crypto.randomUUID().slice(0, 8)}`,
        name: botName,
        isBot: true,
        socket: null,
        media: { audioOn: false, videoOn: false },
        afkStrikes: 0,
        autoBot: true,
        wins: 0,
      });
      emitLobby(room);
      return;
    }
    if (message.type === "remove-player") {
      if (player.id !== room.hostId) throw new Error("Only the host can remove players.");
      if (room.game) throw new Error("Cannot remove players during a game.");
      const targetId = String(message.targetId || "");
      if (!targetId || targetId === room.hostId) throw new Error("Cannot remove the host.");
      const idx = room.players.findIndex((p) => p.id === targetId);
      if (idx < 0) return;
      const [removed] = room.players.splice(idx, 1);
      clearDisconnectTimer(removed);
      room.conference.drop(removed.id);
      if (removed.socket) {
        safeSend(removed.socket, { type: "kicked" });
        removed.socket.data.roomId = null;
        removed.socket.data.playerId = null;
        removed.socket.close(4002, "Removed by host");
      }
      emitLobby(room);
      return;
    }
    if (message.type === "transfer-host") {
      if (player.id !== room.hostId) throw new Error("Only the host can transfer host.");
      if (room.game) throw new Error("Cannot transfer host during a game.");
      const targetId = String(message.targetId || "");
      const target = room.players.find((p) => p.id === targetId && !p.isBot);
      if (!target) throw new Error("Choose a human player to become host.");
      room.hostId = target.id;
      emitLobby(room);
      return;
    }
    if (message.type === "room-settings") {
      if (player.id !== room.hostId) throw new Error("Only the host can change room settings.");
      if (room.game) throw new Error("Cannot change settings after the game has started.");
      if (message.turnTimeoutSec !== undefined) {
        const sec = Number(message.turnTimeoutSec);
        if (!Number.isFinite(sec) || sec < 0 || sec > 120) throw new Error("Invalid turn timer.");
        room.turnTimeoutSec = Math.round(sec);
      }
      if (typeof message.reformation === "boolean") {
        room.reformation = message.reformation;
      }
      if (typeof message.isPublic === "boolean") {
        room.isPublic = message.isPublic;
      }
      if (message.botDifficulty === "normal" || message.botDifficulty === "hard") {
        room.botDifficulty = message.botDifficulty;
      }
      emitLobby(room);
      return;
    }
    if (message.type === "return-to-lobby") {
      if (player.id !== room.hostId) throw new Error("Only the host can return the room to the lobby.");
      if (!room.game) return;
      if (room.game.phase !== "finished") throw new Error("The current game is still in progress.");
      returnToLobby(room);
      return;
    }
    if (message.type === "start" || message.type === "rematch") {
      if (player.id !== room.hostId) throw new Error("Only the host can start the game.");
      if (message.type === "start" && room.game) {
        throw new Error("The game has already started.");
      }
      if (message.type === "rematch" && room.game && room.game.phase !== "finished") {
        throw new Error("The current game is still in progress.");
      }
      const nextPlayers =
        message.type === "rematch"
          ? remainingPlayers(room)
          : room.players;
      if (nextPlayers.length < 2 || nextPlayers.length > 10) throw new Error("Coup rooms need 2 to 10 players.");
      if (message.type === "rematch") {
        room.players = nextPlayers;
        promoteNextHost(room);
      }
      // Only the room's first game draws seats; later rounds keep them.
      if (!room.game && room.roundNumber === 1) room.players = shuffleSeats(room.players);
      if (typeof message.turnTimeoutSec === "number" && Number.isFinite(message.turnTimeoutSec) && message.turnTimeoutSec >= 0 && message.turnTimeoutSec <= 120) {
        room.turnTimeoutSec = Math.round(message.turnTimeoutSec);
      }
      if (typeof message.reformation === "boolean") {
        room.reformation = message.reformation;
      }
      if (message.botDifficulty === "normal" || message.botDifficulty === "hard") {
        room.botDifficulty = message.botDifficulty;
      }
      if (message.type === "rematch") room.roundNumber += 1;
      room.matchId=crypto.randomUUID();
      room.scoredRound = false;
      const requestedFirst = typeof message.firstPlayerId === "string" ? message.firstPlayerId : "random";
      const firstPlayerId =
        requestedFirst && requestedFirst !== "random" && room.players.some((item) => item.id === requestedFirst)
          ? requestedFirst
          : room.players[Math.floor(Math.random() * room.players.length)].id;
      for (const p of room.players) {
        p.afkStrikes = 0;
        p.autoBot = p.isBot;
      }
      const shuffle = drawShuffle(parseShuffleChoice(message.shuffle), room.shuffleBag);
      room.shuffleBag = shuffle.bag;
      room.game = createGame(
        room.players.map((item) => ({ id: item.id, name: item.name, isBot: item.isBot })),
        firstPlayerId,
        undefined,
        { reformation: room.reformation, botDifficulty: room.botDifficulty, shuffleStyle: shuffle.style },
      );
      for (const request of room.joinRequests.values()) holdJoinRequest(room, request);
      emitGame(room);
      emitRoomRoster(room);
      return;
    }
    if (message.type === "resume-control") {
      if (!player.autoBot && player.afkStrikes === 0) return;
      player.afkStrikes = 0;
      player.autoBot = false;
      if (room.game) emitGame(room);
      return;
    }
    if (message.type === "media-status") {
      if (typeof message.audioOn !== "boolean" || typeof message.videoOn !== "boolean") throw new Error("Invalid media status.");
      player.media = { audioOn: message.audioOn, videoOn: message.videoOn };
      emitRoomRoster(room);
      return;
    }
    if (message.type === "request-livekit-ticket") {
      if (!isLiveKitEnabled()) {
        sendError(socket, "LiveKit is not configured on this server.");
        return;
      }
      void room.conference
        .createTicket(player.id, player.name)
        .then((ticket) => {
          if (ticket && player.socket === socket) {
            safeSend(socket, { type: "livekit-ticket", url: ticket.url, token: ticket.token });
          }
        })
        .catch((err) => {
          console.warn("LiveKit createTicket failed:", err);
          if (player.socket === socket) sendError(socket, "Unable to connect to LiveKit media server.");
        });
      return;
    }
    if (!room.game) throw new Error("The host has not started the game.");
    const game = room.game;
    if (message.type === "action") submitAction(game, player.id, (message.action as Parameters<typeof submitAction>[2]) || { id: "income" });
    else if (message.type === "choose-faction") chooseStartingFaction(game, player.id, message.faction === "reformist" ? "reformist" : "loyalist");
    else if (message.type === "challenge") respondChallenge(game, player.id, message.decision as "challenge" | "pass");
    else if (message.type === "embezzle-response") respondEmbezzle(game, player.id, message.decision === "concede" ? "concede" : "show");
    else if (message.type === "block") respondBlock(game, player.id, message.choice as "block" | "allow", (message.role as Parameters<typeof respondBlock>[3]) ?? null);
    else if (message.type === "prove") answerChallenge(game, player.id, message.decision as "prove" | "decline", typeof message.slotIndex === "number" ? message.slotIndex : null);
    else if (message.type === "lose") chooseInfluence(game, player.id, Number(message.slotIndex));
    else if (message.type === "exchange") completeExchange(game, player.id, (message.selection as Parameters<typeof completeExchange>[2]) ?? null);
    else if (message.type === "examine") completeExamine(game, player.id, message.decision === "forceSwap" ? "forceSwap" : "keep");
    else throw new Error("Unknown room action.");
    player.afkStrikes = 0;
    player.autoBot = false;
    emitGame(room);
  } catch (error) {
    sendError(socket, error instanceof Error ? error.message : "The action could not be applied.");
  }
}

function escapeHtmlAttr(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function publicOrigin(request: Request, url: URL): string {
  const proto = (request.headers.get("x-forwarded-proto") || url.protocol.replace(":", "") || "https").split(",")[0].trim();
  const host = (request.headers.get("x-forwarded-host") || request.headers.get("host") || url.host).split(",")[0].trim();
  return `${proto}://${host}`;
}

/** Extra sites that may frame the game. `;` and `,` are stripped so the value cannot add directives. */
const frameAncestors = ["'self'", ...(process.env.FRAME_ANCESTORS ?? "").replace(/[;,]/g, " ").split(/\s+/).filter(Boolean)].join(" ");
const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? "").split(",").map((entry) => entry.trim()).filter(Boolean);
/** scripts/build.ts puts this on the built script tags; it is swapped for a fresh nonce on every page. */
const NONCE_PLACEHOLDER = "__CSP_NONCE__";

/** A browser always sends Origin on a WebSocket handshake, so a handshake without one is refused. */
function isAllowedOrigin(request: Request, url: URL): boolean {
  const origin = request.headers.get("origin");
  if (origin === null) return false;
  let from: URL;
  try { from = new URL(origin); } catch { return false; }
  const own = [
    request.headers.get("host"),
    request.headers.get("x-forwarded-host")?.split(",")[0],
    url.host,
    ...allowedOrigins,
  ];
  return own.some((entry) => {
    const value = entry?.trim();
    if (!value) return false;
    // Parsed the same way as the Origin, so letter case and a default port do not matter. Entries without a scheme
    // (this site's own hosts among them) match on host: behind a proxy that ends TLS the server does not know the scheme.
    try { return new URL(value.includes("://") ? value : `${from.protocol}//${value}`).origin === from.origin; } catch { return false; }
  });
}

/** Endpoint name for the Reporting API; `report-uri` is the older form for browsers without it. Both are relative to the page. */
const CSP_REPORTING = "report-to csp; report-uri csp-report";
const MAX_CSP_REPORT_BYTES = 16_384;
const seenCspReports = new Set<string>();

/** Reads a violation report and logs each kind once. Page URLs are left out because they hold room codes. */
async function receiveCspReport(request: Request): Promise<Response> {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
  // A report always states its length; without one the size is unknown before the body is read.
  const length = Number(request.headers.get("content-length") ?? NaN);
  if (!(length <= MAX_CSP_REPORT_BYTES)) return new Response("Report is too large", { status: 413 });
  let parsed: unknown;
  try { parsed = await request.json(); } catch { return new Response("Bad request", { status: 400 }); }
  for (const item of Array.isArray(parsed) ? parsed.slice(0, 20) : [parsed]) {
    const body = item?.body ?? item?.["csp-report"];
    if (!body || typeof body !== "object") continue;
    const directive = String(body.effectiveDirective ?? body["effective-directive"] ?? body["violated-directive"] ?? "").replace(/[^a-z-]/gi, "").slice(0, 40);
    const blocked = String(body.blockedURL ?? body["blocked-uri"] ?? "");
    const source = URL.canParse(blocked) ? new URL(blocked).origin : blocked.replace(/[^a-z-]/gi, "").slice(0, 40);
    const key = `${directive} ${source}`;
    if (!directive || seenCspReports.has(key) || seenCspReports.size >= 100) continue;
    seenCspReports.add(key);
    console.warn(`CSP violation: ${key.slice(0, 200)}`);
  }
  return new Response(null, { status: 204 });
}

function htmlHeaders(nonce: string | null): Record<string, string> {
  const policy = [`frame-ancestors ${frameAncestors}`, "object-src 'none'", "base-uri 'none'"];
  // Without the placeholder (a dist/ from an older build) a nonce policy would block the app itself.
  if (nonce) policy.push(`script-src 'nonce-${nonce}' 'strict-dynamic' 'unsafe-inline' 'self' https: 'report-sample'`);
  return {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-cache",
    "content-security-policy": [...policy, CSP_REPORTING].join("; "),
    "content-security-policy-report-only": `require-trusted-types-for 'script'; ${CSP_REPORTING}`,
    "reporting-endpoints": 'csp="csp-report"',
    // The older header knows no list of sites, so it is only right while nobody else may frame the game.
    ...(frameAncestors === "'self'" && { "x-frame-options": "SAMEORIGIN" }),
    "referrer-policy": "strict-origin-when-cross-origin",
    "cross-origin-opener-policy": "same-origin-allow-popups",
    "cross-origin-resource-policy": "same-origin",
    "permissions-policy": "camera=(self), microphone=(self), accelerometer=(self), gyroscope=(self), geolocation=()",
  };
}

async function renderIndexHtml(request: Request, url: URL, filePath: string): Promise<Response> {
  const file = Bun.file(filePath);
  if (!(await file.exists())) return new Response("Not found", { status: 404 });
  let html = await file.text();
  // Filled in before any request value goes into the page.
  const nonce = html.includes(NONCE_PLACEHOLDER) ? Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64") : null;
  if (nonce) html = html.replaceAll(NONCE_PLACEHOLDER, () => nonce);
  // An invite link opens the join form, not the menu, so the menu's cover art is not needed.
  if (url.searchParams.has("room")) html = html.replace(/<link[^>]*\sdata-cover-preload[^>]*>/, "");

  const origin = publicOrigin(request, url);
  const prefix = basePath && url.pathname.startsWith(`${basePath}/`) ? basePath : "";
  const canonicalUrl = `${origin}${prefix}/${url.search}`;
  const imageUrl = `${origin}${prefix}/assets/og-cover.jpg`;
  const roomParam = (url.searchParams.get("room") || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);

  let title = "COUP — ราชสำนักแห่งเถ้าถ่าน (Court of Ashes)";
  let description = "เกมบลัฟ ท้าทาย และชิงไหวพริบ 2–10 ผู้เล่น — 5 บทบาท สูงสุด 25 ไพ่ ผู้รอดชีวิตหนึ่งเดียว";
  if (roomParam) {
    const room = rooms.get(roomParam);
    title = `เข้าร่วมห้อง ${roomParam} · COUP — ราชสำนักแห่งเถ้าถ่าน`;
    description = room && !room.game
      ? `คำเชิญเข้าห้อง ${roomParam} (ผู้เล่นรออยู่ ${room.players.length}/10 คน) — แตะเพื่อเข้าร่วมเกม Coup ออนไลน์ทันที`
      : `คำเชิญเข้าห้อง ${roomParam} — แตะเพื่อเข้าร่วมเกม Coup ออนไลน์ทันที`;
  }

  const eTitle = escapeHtmlAttr(title);
  const eDesc = escapeHtmlAttr(description);
  const eUrl = escapeHtmlAttr(canonicalUrl);
  const eImg = escapeHtmlAttr(imageUrl);

  // Replacer functions: a `$&` in the URL must stay text instead of expanding to the matched markup.
  const fill = (pattern: RegExp, value: string) => {
    html = html.replace(pattern, (_match, before: string, after: string) => `${before}${value}${after}`);
  };
  fill(/(<title>)[^<]*(<\/title>)/, eTitle);
  fill(/(<meta\s+name="description"\s+content=")[^"]*(")/, eDesc);
  fill(/(<meta\s+property="og:title"\s+content=")[^"]*(")/, eTitle);
  fill(/(<meta\s+property="og:description"\s+content=")[^"]*(")/, eDesc);
  fill(/(<meta\s+property="og:url"\s+content=")[^"]*(")/, eUrl);
  fill(/(<meta\s+property="og:image"\s+content=")[^"]*(")/, eImg);
  fill(/(<meta\s+name="twitter:title"\s+content=")[^"]*(")/, eTitle);
  fill(/(<meta\s+name="twitter:description"\s+content=")[^"]*(")/, eDesc);
  fill(/(<meta\s+name="twitter:image"\s+content=")[^"]*(")/, eImg);

  return new Response(html, { headers: htmlHeaders(nonce) });
}

restorePersistedRooms();

const memberSockets=new Set<ServerWebSocket<SocketData>>();
if (enabled) {
  setInterval(async () => {
    const sessions = [...memberSockets].map(socket => socket.data.identity!.session);
    try {
      const invalid = new Set(await invalidSessions(sessions));
      for (const socket of memberSockets) {
        if (invalid.has(socket.data.identity!.session)) socket.close(4003, "Session revoked");
      }
    } catch {
      for (const socket of memberSockets) socket.close(4003, "Cannot verify session");
    }
  }, 30000).unref();
}
function disconnectMember(id:string,session?:string){
 for(const socket of memberSockets){
   const identity=socket.data.identity;
   if(identity?.id===id && (!session||identity.session===session))socket.close(4003,"Session revoked");
 }
}
function activeRooms(id: string) {
  return [...rooms.values()]
    .filter((room) => room.players.some((player) => !player.isBot && player.userId === id))
    .map((room) => room.id);
}
async function route(request: Request, serverInstance: Server<SocketData>): Promise<Response | undefined> {
  const url = new URL(request.url);
  if (basePath && url.pathname === basePath) {
    return new Response(null, {
      status: 302,
      headers: { location: `${basePath}/${url.search}` },
    });
  }
  const routePath = basePath && url.pathname.startsWith(`${basePath}/`)
    ? url.pathname.slice(basePath.length)
    : url.pathname;
  const sameOriginOnly = { "cross-origin-resource-policy": "same-origin" };
  if (routePath === "/health") return Response.json({ ok: true, rooms: rooms.size, livekit: isLiveKitEnabled(), basePath: basePath || "/" }, { headers: sameOriginOnly });
  if(routePath==="/api/member"||routePath.startsWith("/api/auth/")){
    try{return await membership(request,routePath,activeRooms,disconnectMember,refreshFlair);}
    catch(err){console.error("Membership unavailable",err);return Response.json({}, {status:503});}
  }
  if (routePath === "/api/rooms") {
    // The lobby list is for this site's own page. A client that sends no Sec-Fetch-Site is let through.
    const headers = { ...sameOriginOnly, "cache-control": "no-store", vary: "Sec-Fetch-Site" };
    if (request.headers.get("sec-fetch-site") === "cross-site") return new Response("Forbidden", { status: 403, headers });
    const list = [...rooms.values()]
      .filter((room) => room.isPublic && room.players.some((p) => !p.isBot && (Boolean(p.socket) || Boolean(p.disconnectTimer))))
      .map((room) => ({
        roomId: room.id,
        hostName: room.players.find((p) => p.id === room.hostId)?.name ?? "Host",
        playerCount: room.players.length,
        maxPlayers: 10,
        spectatorCount: room.spectators.length,
        reformation: room.reformation,
        botDifficulty: room.botDifficulty,
        status: room.game ? (room.game.phase === "finished" ? "finished" : "playing") : "lobby",
        turnNumber: room.game?.turnNumber ?? 0,
      }))
      .sort((a, b) => (a.status === "lobby" ? 0 : 1) - (b.status === "lobby" ? 0 : 1));
    return Response.json({ rooms: list }, { headers });
  }
  if (routePath === "/csp-report") return receiveCspReport(request);
  if (routePath === "/ws") {
    if (!isAllowedOrigin(request, url)) return new Response("Forbidden", { status: 403 });
    const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0].trim().slice(0, 64);
    const address = forwarded || serverInstance.requestIP(request)?.address;
    let identity: Identity | undefined;
    try {
      identity = await identify(request.headers);
    } catch {
      return new Response("Cannot verify session", { status: 503 });
    }
    if(identity?.banned)return new Response("Forbidden",{status:403});
    if (serverInstance.upgrade(request, { data: { identity, roomId: null, playerId: null, address } })) return undefined;
    return new Response("WebSocket upgrade required", { status: 426 });
  }
  let pathname: string;
  try { pathname = decodeURIComponent(routePath); } catch { return new Response("Bad request", { status: 400 }); }
  const relative = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const filePath = resolve(root, relative);
  if (filePath !== root && !filePath.startsWith(`${root}${sep}`)) return new Response("Forbidden", { status: 403 });
  if (relative === "index.html") return renderIndexHtml(request, url, filePath);
  const file = Bun.file(filePath);
  if (!(await file.exists())) return new Response("Not found", { status: 404 });
  const cacheControl = /^assets\/.*-[A-Za-z0-9_-]{6,}\.[a-z0-9]+$/i.test(relative)
    ? "public, max-age=31536000, immutable"
    : relative.startsWith("assets/") || /\.(?:ico|png|svg|webp|webmanifest)$/i.test(relative)
      ? "public, max-age=86400"
      : "no-cache";
  // Link previews and app launchers load these from other sites.
  const isShared = /(?:^|\/)og-cover\.jpg$|\.(?:ico|webmanifest)$|(?:^|\/)(?:apple-touch-)?icon[^/]*\.(?:png|svg)$/i.test(relative);
  return new Response(file, {
    headers: {
      "cross-origin-resource-policy": isShared ? "cross-origin" : "same-origin",
      "content-type": contentTypes[extname(filePath)] || "application/octet-stream",
      "cache-control": cacheControl,
    },
  });
}

const server = Bun.serve<SocketData>({
  port: Number(process.env.PORT || 3211),
  hostname: process.env.HOST || "::",
  async fetch(request, serverInstance) {
    const response = await route(request, serverInstance);
    response?.headers.set("x-content-type-options", "nosniff");
    return response;
  },
  websocket: {
    idleTimeout: 120,
    sendPings: true,
    open(socket) {if(socket.data.identity)memberSockets.add(socket);},
    message(socket, raw) {
      if(socket.data.identity && socket.data.identity.expires<=Date.now())return socket.close(4003,"Session expired");
      if (String(raw).length > 128_000) return sendError(socket, "Message is too large.");
      let parsed: unknown;
      try { parsed = JSON.parse(String(raw)); } catch { return sendError(socket, "Invalid message."); }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return sendError(socket, "Invalid message.");
      const message = parsed as Record<string, unknown>;
      if (message.type === "ping") {
        safeSend(socket, { type: "pong" });
        return;
      }
      if (!socket.data.roomId) handleInitial(socket, message);
      else handleRoomMessage(socket, message);
    },
    close(socket) {
      memberSockets.delete(socket);
      // Before the room lookup: a code joiner who is still waiting belongs to no room yet.
      cancelJoinRequest(socket);
      const room = roomFor(socket);
      if (!room) return;
      if (socket.data.isSpectator) {
        room.spectators = room.spectators.filter((s) => !(s.id === socket.data.playerId && s.socket === socket));
        if (rooms.has(room.id)) {
          if (!room.game) emitLobby(room);
          else emitRoomRoster(room);
        }
        return;
      }
      const player = room.players.find((item) => item.id === socket.data.playerId);
      if (player?.socket === socket) {
        player.socket = null;
        player.media = { audioOn: false, videoOn: false };
        clearDisconnectTimer(player);
        if (room) {
          player.disconnectTimer = setTimeout(() => {
            player.disconnectTimer = null;
            if (!rooms.has(room.id) || player.socket) return;
            departPlayer(room, player, false);
          }, DISCONNECT_GRACE_MS);
        }
      }
      if (room && rooms.has(room.id)) {
        if (!room.game) emitLobby(room);
        else emitRoomRoster(room);
      }
    },
  },
});

// Periodically clean up empty / stale rooms to prevent memory leaks
setInterval(() => {
  const now = Date.now();
  for (const [, room] of rooms) {
    if (room.game && room.game.phase !== "finished" && room.turnDeadline !== null && !room.turnTimer && now >= room.turnDeadline + 1_000) {
      console.warn(`Stale turn deadline detected in room ${room.id}; re-arming timer.`);
      emitGame(room);
    }
  }
}, 5_000).unref();

setInterval(() => {
  const now = Date.now();
  for (const [id, room] of rooms) {
    const anyHumanConnected = room.players.some((p) => !p.isBot && p.socket && p.socket.readyState === 1);
    if (!anyHumanConnected && now - room.lastActivity > ROOM_IDLE_MS) {
      destroyRoom(room);
    }
  }
}, 60_000).unref();

console.log(`Court of Ashes (Bun + LiveKit) running at http://localhost:${server.port}${basePath ? ` and http://localhost:${server.port}${basePath}/` : ""} (LiveKit: ${isLiveKitEnabled() ? "enabled" : "off"}, persisted rooms: ${rooms.size})`);

function shutdownGracefully(): void {
  for (const room of rooms.values()) persistRoom(room);
  roomStore.close();
  server.stop();
  process.exit(0);
}

process.on("SIGINT", shutdownGracefully);
process.on("SIGTERM", shutdownGracefully);
