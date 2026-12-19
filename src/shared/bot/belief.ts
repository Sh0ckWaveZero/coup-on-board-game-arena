import { ALL_ROLE_IDS, roleCopiesCount, type GameState, type PlayerState, type RoleId } from "../engine";
import type { GameEvent } from "../events";

export const ROLE_INDEX: Record<RoleId, number> = { duke: 0, assassin: 1, captain: 2, ambassador: 3, inquisitor: 4, contessa: 5 };
export const ROLE_COUNT = ALL_ROLE_IDS.length;
const MAX_WEIGHT = 40;
const DUKE = 0;
const ASSASSIN = 1;
const CAPTAIN = 2;
const AMBASSADOR = 3;
const INQUISITOR = 4;
const CONTESSA = 5;

/**
 * What the public history says about every player's hidden cards: one multiplier per player and
 * role (1 = nothing known, 0 = certainly not held, above 1 = more likely than a random card).
 * It is replayed from the event log, so it never needs to be stored.
 */
export class Belief {
  readonly weights: Float64Array;
  readonly indexOf = new Map<string, number>();

  constructor(playerIds: readonly string[]) {
    playerIds.forEach((id, index) => this.indexOf.set(id, index));
    this.weights = new Float64Array(playerIds.length * ROLE_COUNT).fill(1);
  }

  row(playerId: string): number {
    return this.indexOf.get(playerId) ?? -1;
  }

  set(row: number, role: number, value: number): void {
    if (row >= 0) this.weights[row * ROLE_COUNT + role] = Math.min(MAX_WEIGHT, Math.max(0, value));
  }

  mul(row: number, role: number, factor: number): void {
    if (row >= 0) this.set(row, role, this.weights[row * ROLE_COUNT + role] * factor);
  }

  /** Move every weight of a player toward 1: 0 keeps them, 1 means the hand is unknown again. */
  decay(row: number, amount: number): void {
    if (row < 0) return;
    for (let role = 0; role < ROLE_COUNT; role += 1) {
      const weight = this.weights[row * ROLE_COUNT + role];
      this.set(row, role, weight <= 1 ? 1 - (1 - weight) * (1 - amount) : weight ** (1 - amount));
    }
  }
}

export function buildBelief(game: GameState): Belief {
  const belief = new Belief(game.players.map((player) => player.id));
  for (const event of game.events ?? []) applyEvent(belief, event);
  return belief;
}

/** How much more likely a player holds a role after claiming it. Blocks are stronger evidence than actions. */
function claimLikelihood(role: number, kind: "action" | "block"): number {
  if (kind === "block") return role === CONTESSA ? 2 : role === DUKE ? 9 : 5;
  return role === CAPTAIN || role === INQUISITOR ? 3 : 4;
}

export function applyEvent(belief: Belief, event: GameEvent): void {
  switch (event.type) {
    case "claim": {
      const row = belief.row(event.playerId);
      const role = ROLE_INDEX[event.role];
      belief.mul(row, role, belief.weights[row * ROLE_COUNT + role] > 1 ? 2 : claimLikelihood(role, event.kind));
      break;
    }
    case "proved": // the card went back into the deck and was replaced by a random one
      belief.set(belief.row(event.playerId), ROLE_INDEX[event.role], 1);
      break;
    case "declined": // caught bluffing: they hold none of that role
      belief.set(belief.row(event.playerId), ROLE_INDEX[event.role], 0);
      break;
    case "embezzleClaim":
      belief.mul(belief.row(event.playerId), DUKE, 0.17);
      break;
    case "embezzleHasDuke":
      belief.set(belief.row(event.playerId), DUKE, MAX_WEIGHT);
      break;
    case "embezzleConceded":
      belief.set(belief.row(event.playerId), DUKE, 0);
      break;
    case "handReplaced":
      belief.decay(belief.row(event.playerId), 1);
      break;
    case "allow": {
      const row = belief.row(event.playerId);
      if (event.action === "foreignAid") belief.mul(row, DUKE, 0.3);
      else if (event.action === "steal" && event.targetCoins > 0) {
        for (const role of [CAPTAIN, AMBASSADOR, INQUISITOR]) belief.mul(row, role, 0.35);
      } else if (event.action === "assassinate") belief.mul(row, CONTESSA, 0.08);
      break;
    }
    case "openAction": {
      const row = belief.row(event.playerId);
      belief.mul(row, DUKE, event.action === "foreignAid" ? 0.3 : 0.6);
      if (event.coins >= 3) belief.mul(row, ASSASSIN, 0.6);
      if (event.rivalWithCoins) belief.mul(row, CAPTAIN, 0.65);
      if (event.rivalTargetable) {
        belief.mul(row, AMBASSADOR, 0.7);
        belief.mul(row, INQUISITOR, 0.7);
      }
      break;
    }
    case "exchange":
      belief.decay(belief.row(event.playerId), Math.min(1, event.swapped * 0.5));
      break;
    case "examine": {
      const row = belief.row(event.targetId);
      if (event.forcedSwap) belief.decay(row, 0.5);
      else for (const role of [DUKE, ASSASSIN, CONTESSA]) belief.mul(row, role, 0.7);
      break;
    }
  }
}

/** Copies of each role that the viewer cannot see: in other players' hands or in the deck. */
export function unseenCounts(game: GameState, viewer: PlayerState): number[] {
  const counts = new Array<number>(ROLE_COUNT).fill(roleCopiesCount(game.players.length));
  for (const player of game.players) {
    for (const card of player.influence) {
      if (card.faceUp || player.id === viewer.id) counts[ROLE_INDEX[card.role]] -= 1;
    }
  }
  return counts.map((count) => Math.max(0, count));
}

/** Rough P(target holds at least one hidden copy of role), as seen by viewer. */
export function hasRoleProb(game: GameState, viewer: PlayerState, target: PlayerState, role: RoleId, belief: Belief): number {
  const row = belief.row(target.id);
  if (row < 0) return 0;
  const hidden = target.influence.filter((card) => !card.faceUp);
  if (target.id === viewer.id) return hidden.some((card) => card.role === role) ? 1 : 0;
  if (hidden.length === 0) return 0;
  const unseen = unseenCounts(game, viewer);
  let total = 0;
  for (let index = 0; index < ROLE_COUNT; index += 1) total += unseen[index] * belief.weights[row * ROLE_COUNT + index];
  if (total <= 0) return 0;
  const wanted = ROLE_INDEX[role];
  const weight = unseen[wanted] * belief.weights[row * ROLE_COUNT + wanted];
  const first = weight / total;
  if (hidden.length === 1) return first;
  const rest = unseen[wanted] > 1 ? (weight - belief.weights[row * ROLE_COUNT + wanted]) / Math.max(1e-9, total - belief.weights[row * ROLE_COUNT + wanted]) : 0;
  return Math.min(1, 1 - (1 - first) * (1 - rest));
}

export interface KnownCard {
  targetId: string;
  slotIndex: number;
  role: RoleId;
}

/** Cards this viewer has seen privately (Inquisitor's Examine) that have not been replaced since. */
export function knownCards(game: GameState, viewerId: string): KnownCard[] {
  const known = new Map<string, KnownCard>();
  for (const event of game.events ?? []) {
    if (event.type === "examine") {
      const stale = known.get(event.targetId);
      if (event.forcedSwap && stale?.slotIndex === event.slotIndex) known.delete(event.targetId);
      if (event.actorId === viewerId && !event.forcedSwap) known.set(event.targetId, { targetId: event.targetId, slotIndex: event.slotIndex, role: event.role });
    } else if (event.type === "exchange" || event.type === "handReplaced" || event.type === "proved") {
      known.delete(event.playerId);
    }
  }
  return [...known.values()].filter((card) => {
    const target = game.players.find((player) => player.id === card.targetId);
    const slot = target?.influence[card.slotIndex];
    return Boolean(slot && !slot.faceUp);
  });
}
