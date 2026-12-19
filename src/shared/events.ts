import type { ActionId, RoleId } from "./engine";

/**
 * Structured, public log of what happened in a game. The engine appends one event next to each
 * log line that carries information about hidden cards, so bots can reason about the history
 * instead of parsing prose. Never sent to clients.
 */
export type GameEvent =
  | { type: "claim"; playerId: string; role: RoleId; kind: "action" | "block"; action: ActionId }
  | { type: "embezzleClaim"; playerId: string }
  | { type: "proved"; playerId: string; role: RoleId; challengerId: string }
  | { type: "declined"; playerId: string; role: RoleId; challengerId: string }
  | { type: "embezzleHasDuke"; playerId: string; challengerId: string }
  | { type: "embezzleConceded"; playerId: string; challengerId: string }
  | { type: "handReplaced"; playerId: string; reason: "embezzleShow" }
  | { type: "allow"; playerId: string; action: ActionId; targetCoins: number }
  | {
      type: "openAction";
      playerId: string;
      action: "income" | "foreignAid";
      coins: number;
      rivalWithCoins: boolean;
      rivalTargetable: boolean;
    }
  | { type: "exchange"; playerId: string; swapped: number }
  | { type: "examine"; actorId: string; targetId: string; slotIndex: number; role: RoleId; forcedSwap: boolean };

export const EVENT_LOG_LIMIT = 400;

/** Append an event. Games restored from older snapshots have no `events` yet, so it is created lazily. */
export function pushEvent(game: { events?: GameEvent[] }, event: GameEvent): void {
  const events = game.events ?? (game.events = []);
  events.push(event);
  if (events.length > EVENT_LOG_LIMIT) events.splice(0, events.length - EVENT_LOG_LIMIT);
}
