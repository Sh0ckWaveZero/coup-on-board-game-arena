import {
  ASSASSINATE_COST,
  ALL_ROLE_IDS,
  REFORMATION_ROLE_IDS,
  ROLE_IDS,
  roleCopiesCount,
  type GameState,
  type PlayerState,
  type RoleId,
} from "../engine";
import type { GameEvent } from "../events";

export const ROLE_INDEX: Record<RoleId, number> = { duke: 0, assassin: 1, captain: 2, ambassador: 3, inquisitor: 4, contessa: 5 };
export const ROLE_COUNT = ALL_ROLE_IDS.length;
const DUKE = 0;
const ASSASSIN = 1;
const CAPTAIN = 2;
const AMBASSADOR = 3;
const INQUISITOR = 4;
const CONTESSA = 5;

/** Weight of a role nothing is known about: as likely as any random card. */
export const UNKNOWN = 1;
/** Weight of a role the player certainly does not hold. */
const IMPOSSIBLE = 0;
/** Upper bound on how sure the table can be of a hidden card. */
const MAX_WEIGHT = 40;
/** A share of evidence: none, and all of it. */
const NO_EVIDENCE = 0;
const ALL_EVIDENCE = 1;
/** No copy of a role left that the viewer cannot see. */
const NONE_LEFT = 0;
/** Probabilities: impossible and certain. */
const NEVER = 0;
const SURE = 1;
/** A hand of a single hidden card needs no second draw. */
const ONE_CARD = 1;
/** How many times more likely a player holds a role after claiming it. Blocks are stronger evidence than actions. */
const CLAIM = {
  action: 4,
  captainOrInquisitor: 3,
  /** Saying it again while the earlier claim still stands adds less than the first time. */
  repeat: 2,
  blockContessa: 2,
  blockSteal: 5,
  blockForeignAid: 9,
} as const;

/** Claiming Embezzle is a statement about not holding the Duke. */
const EMBEZZLE_DUKE = 0.17;

/** A player who stood aside makes the role that could have blocked less likely. */
const STOOD_ASIDE = { foreignAidDuke: 0.3, stealBlocker: 0.35, assassinateContessa: 0.08 } as const;

/** Taking a plain coin move instead of a role move says something about the roles not used. */
const PLAIN_MOVE = { foreignAidDuke: 0.3, incomeDuke: 0.6, fundedAssassin: 0.6, captain: 0.65, exchangeRole: 0.7 } as const;

/** The share of the evidence that one replaced card wipes out. */
const DECAY_PER_REPLACED_CARD = 0.5;

/** A card the Inquisitor looked at and left in place is less likely to be one of the strong roles. */
const KEPT_BY_INQUISITOR = 0.7;

/**
 * What the public history says about every player's hidden cards: one multiplier per player and
 * role (UNKNOWN = nothing known, IMPOSSIBLE = certainly not held, above UNKNOWN = more likely than a
 * random card). It is replayed from the event log, so it never needs to be stored.
 */
export class Belief {
  readonly weights: Float64Array;
  readonly indexOf = new Map<string, number>();

  constructor(playerIds: readonly string[]) {
    playerIds.forEach((id, index) => this.indexOf.set(id, index));
    this.weights = new Float64Array(playerIds.length * ROLE_COUNT).fill(UNKNOWN);
  }

  row(playerId: string): number {
    return this.indexOf.get(playerId) ?? -1;
  }

  set(row: number, role: number, value: number): void {
    if (row >= 0) this.weights[row * ROLE_COUNT + role] = Math.min(MAX_WEIGHT, Math.max(IMPOSSIBLE, value));
  }

  mul(row: number, role: number, factor: number): void {
    if (row >= 0) this.set(row, role, this.weights[row * ROLE_COUNT + role] * factor);
  }

  /** Move every weight of a player toward UNKNOWN: no share keeps them, all of it means the hand is unknown again. */
  decay(row: number, share: number): void {
    if (row < 0) return;
    const kept = ALL_EVIDENCE - share;
    for (let role = 0; role < ROLE_COUNT; role += 1) {
      const weight = this.weights[row * ROLE_COUNT + role];
      this.set(row, role, weight <= UNKNOWN ? UNKNOWN - (UNKNOWN - weight) * kept : weight ** kept);
    }
  }
}

export function buildBelief(game: GameState): Belief {
  const belief = new Belief(game.players.map((player) => player.id));
  for (const event of game.events ?? []) applyEvent(belief, event);
  return belief;
}

function claimLikelihood(role: number, kind: "action" | "block"): number {
  if (kind === "block") return role === CONTESSA ? CLAIM.blockContessa : role === DUKE ? CLAIM.blockForeignAid : CLAIM.blockSteal;
  return role === CAPTAIN || role === INQUISITOR ? CLAIM.captainOrInquisitor : CLAIM.action;
}

export function applyEvent(belief: Belief, event: GameEvent): void {
  switch (event.type) {
    case "claim": {
      const row = belief.row(event.playerId);
      const role = ROLE_INDEX[event.role];
      belief.mul(row, role, belief.weights[row * ROLE_COUNT + role] > UNKNOWN ? CLAIM.repeat : claimLikelihood(role, event.kind));
      break;
    }
    case "proved": // the card went back into the deck and was replaced by a random one
      belief.set(belief.row(event.playerId), ROLE_INDEX[event.role], UNKNOWN);
      break;
    case "declined": // caught bluffing: they hold none of that role
      belief.set(belief.row(event.playerId), ROLE_INDEX[event.role], IMPOSSIBLE);
      break;
    case "embezzleClaim":
      belief.mul(belief.row(event.playerId), DUKE, EMBEZZLE_DUKE);
      break;
    case "embezzleHasDuke":
      belief.set(belief.row(event.playerId), DUKE, MAX_WEIGHT);
      break;
    case "embezzleConceded":
      belief.set(belief.row(event.playerId), DUKE, IMPOSSIBLE);
      break;
    case "handReplaced":
      belief.decay(belief.row(event.playerId), ALL_EVIDENCE);
      break;
    case "allow": {
      const row = belief.row(event.playerId);
      if (event.action === "foreignAid") belief.mul(row, DUKE, STOOD_ASIDE.foreignAidDuke);
      else if (event.action === "steal" && event.targetCoins > 0) {
        for (const role of [CAPTAIN, AMBASSADOR, INQUISITOR]) belief.mul(row, role, STOOD_ASIDE.stealBlocker);
      } else if (event.action === "assassinate") belief.mul(row, CONTESSA, STOOD_ASIDE.assassinateContessa);
      break;
    }
    case "openAction": {
      const row = belief.row(event.playerId);
      belief.mul(row, DUKE, event.action === "foreignAid" ? PLAIN_MOVE.foreignAidDuke : PLAIN_MOVE.incomeDuke);
      if (event.coins >= ASSASSINATE_COST) belief.mul(row, ASSASSIN, PLAIN_MOVE.fundedAssassin);
      if (event.rivalWithCoins) belief.mul(row, CAPTAIN, PLAIN_MOVE.captain);
      if (event.rivalTargetable) {
        belief.mul(row, AMBASSADOR, PLAIN_MOVE.exchangeRole);
        belief.mul(row, INQUISITOR, PLAIN_MOVE.exchangeRole);
      }
      break;
    }
    case "exchange":
      belief.decay(belief.row(event.playerId), Math.min(ALL_EVIDENCE, event.swapped * DECAY_PER_REPLACED_CARD));
      break;
    case "examine": {
      const row = belief.row(event.targetId);
      if (event.forcedSwap) belief.decay(row, DECAY_PER_REPLACED_CARD);
      else for (const role of [DUKE, ASSASSIN, CONTESSA]) belief.mul(row, role, KEPT_BY_INQUISITOR);
      break;
    }
  }
}

/** Copies of each active role that the viewer cannot see in other hands, the deck, or a pending private draw. */
export function unseenCounts(game: GameState, viewer: PlayerState): number[] {
  const activeRoles = game.reformation ? REFORMATION_ROLE_IDS : ROLE_IDS;
  const copies = roleCopiesCount(game.players.length);
  const counts = new Array<number>(ROLE_COUNT).fill(NO_EVIDENCE);
  for (const role of activeRoles) counts[ROLE_INDEX[role]] = copies;
  const viewerId = viewer.id;
  for (const player of game.players) {
    const own = player.id === viewerId;
    for (const card of player.influence) {
      if (card.faceUp || own) {
        const index = ROLE_INDEX[card.role];
        if (counts[index] > NONE_LEFT) counts[index] -= 1;
      }
    }
  }
  return counts;
}

/**
 * Rough P(target holds at least one hidden copy of role), as seen by viewer. `unseen` is the
 * viewer's `unseenCounts`; pass it when calling for several targets of the same unchanged game.
 */
export function hasRoleProb(game: GameState, viewer: PlayerState, target: PlayerState, role: RoleId, belief: Belief, unseen = unseenCounts(game, viewer)): number {
  const row = belief.row(target.id);
  if (row < 0) return NEVER;
  let hiddenCount = 0;
  let holdsRole = false;
  for (const card of target.influence) {
    if (card.faceUp) continue;
    hiddenCount += 1;
    if (target.id === viewer.id && card.role === role) holdsRole = true;
  }
  if (target.id === viewer.id) return holdsRole ? SURE : NEVER;
  if (hiddenCount === 0) return NEVER;
  let total = 0;
  for (let index = 0; index < ROLE_COUNT; index += 1) total += unseen[index] * belief.weights[row * ROLE_COUNT + index];
  if (total <= 0) return NEVER;
  const wanted = ROLE_INDEX[role];
  const weight = unseen[wanted] * belief.weights[row * ROLE_COUNT + wanted];
  const firstHit = weight / total;
  if (hiddenCount === ONE_CARD) return firstHit;

  let probability = firstHit;
  for (let index = 0; index < ROLE_COUNT; index += 1) {
    if (index === wanted || unseen[index] <= NO_EVIDENCE) continue;
    const otherWeight = belief.weights[row * ROLE_COUNT + index];
    const firstMissWithOtherRole = unseen[index] * otherWeight / total;
    const remainingTotal = total - otherWeight;
    if (firstMissWithOtherRole <= NEVER || remainingTotal <= NEVER) continue;
    probability += firstMissWithOtherRole * (weight / remainingTotal);
  }
  return Math.min(SURE, Math.max(NEVER, probability));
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
