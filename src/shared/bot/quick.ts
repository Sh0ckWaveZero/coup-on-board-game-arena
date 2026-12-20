import {
  ASSASSINATE_COST,
  COUP_COST,
  CONVERT_SELF_COST,
  MUST_COUP_COINS,
  ROLE_ID,
  STEAL_LIMIT,
  canTarget,
  type ActionInput,
  type ExchangeSelection,
  type GameState,
  type PlayerState,
  type RoleId,
} from "../engine";
import { hasRoleProb, unseenCounts, type Belief } from "./belief";

export type Rng = () => number;

/** Either faction is as good as the other. */
export const EVEN_ODDS = 0.5;

/** Rough value of holding a role where a quick judgement is enough. */
export const ROLE_VALUE: Record<RoleId, number> = { duke: 1, assassin: 0.85, contessa: 0.9, captain: 0.8, inquisitor: 0.7, ambassador: 0.55 };

/** How the table changes what a card is worth. */
const WORTH_LESS_WITHOUT = {
  /** Nobody can pay for an assassination, so nothing to stop. */
  armedRival: { contessa: 0.55, assassin: 0.8 },
} as const;
const ENDGAME_EXCHANGE_BONUS = 1.2;
const LAST_RIVAL = 1;
/** With a single hidden card left, losing it ends the game for that player. */
const LAST_CARD = 1;

/** The Reserve has to be worth a turn before claiming Embezzle. */
const EMBEZZLE_WORTH_RESERVE = 2;
/** How many of the richest rivals a Coup picks between. */
const COUP_CANDIDATES = 2;

/** Rates of the average player the simulations are built on: what they do when they hold the card, and when they do not. */
const HABIT = {
  coupAtSeven: 0.8,
  embezzle: 0.7,
  assassinateHolding: 0.55,
  assassinateWithout: 0.1,
  taxHolding: 0.85,
  stealHolding: 0.6,
  stealWithout: 0.13,
  exchangeHolding: 0.35,
  examine: 0.3,
  inquisitorExchange: 0.3,
  convertSelf: 0.05,
  foreignAid: 0.6,
} as const;

/** Cut-offs of one roll that picks a bluff when nothing held is worth using; the gaps between them are the bluff rates. */
const BLUFF_ROLL = { tax: 0.1, assassinate: 0.17, steal: 0.26, exchange: 0.3 } as const;
/** A bluffing exchange only makes sense with two cards to improve. */
const FULL_HAND = 2;

/** A claim is challenged when the chance that it is backed by a card looks lower than this, plus some noise. */
const CHALLENGE = { embezzle: 0.52, claim: 0.47, aimedAtMe: 0.5, noise: 0.2 } as const;

/** How often the average player blocks without the card. */
const BLUFFED_BLOCK = { contessa: 0.45, steal: 0.15, foreignAid: 0.08 } as const;

/** As the Inquisitor, swap out a card at least this valuable to its owner. */
const SWAP_WORTH = 0.8;

export const hidden = (player: PlayerState | undefined) => (player ? player.influence.filter((card) => !card.faceUp) : []);
/** Face-down cards left, counted without building an array: compared on every simulated step. */
export const hiddenCount = (player: PlayerState | undefined): number => {
  if (!player) return 0;
  let count = 0;
  for (const card of player.influence) if (!card.faceUp) count += 1;
  return count;
};
export const alive = (player: PlayerState | undefined) => hiddenCount(player) > 0;
export const playerById = (game: GameState, id: string | null | undefined) => game.players.find((player) => player.id === id);

export function roleValue(role: RoleId, game: GameState, owner: PlayerState): number {
  const rivals = game.players.filter((player) => player.id !== owner.id && alive(player));
  const armed = rivals.some((rival) => rival.coins >= ASSASSINATE_COST);
  let value = ROLE_VALUE[role];
  if (role === ROLE_ID.contessa && !armed) value *= WORTH_LESS_WITHOUT.armedRival.contessa;
  if (role === ROLE_ID.assassin && owner.coins < ASSASSINATE_COST && !armed) value *= WORTH_LESS_WITHOUT.armedRival.assassin;
  if ((role === ROLE_ID.ambassador || role === ROLE_ID.inquisitor) && rivals.length <= LAST_RIVAL) value *= ENDGAME_EXCHANGE_BONUS;
  return value;
}

const pick = <T,>(rng: Rng, list: T[]): T => list[Math.floor(rng() * list.length)];
const chance = (rng: Rng, rate: number) => rng() < rate;

/** Rivals the actor may target, most threatening first: by coins or by remaining influence. */
function threats(game: GameState, actorId: string, byCoins: boolean): PlayerState[] {
  // The players are already looked up here, so the engine rule is asked without a search per rival.
  const actor = playerById(game, actorId);
  if (!actor) return [];
  return game.players
    .filter((player) => player.id !== actorId && canTarget(game, actor, player))
    .sort((a, b) => (byCoins ? b.coins - a.coins : hiddenCount(b) - hiddenCount(a) || b.coins - a.coins));
}

/**
 * Fast policy for the players inside a simulation: a plausible average player who uses the cards
 * held, bluffs at human-like rates and weighs claims with the belief. It looks only at its own
 * hand and public information, never at the sampled cards of others.
 */
export function quickAction(game: GameState, actorId: string, belief: Belief, rng: Rng): ActionInput {
  const actor = playerById(game, actorId)!;
  const roles = hidden(actor).map((card) => card.role);
  const has = (role: RoleId) => roles.includes(role);
  const targets = threats(game, actorId, true);
  const influence = threats(game, actorId, false);
  const rich = targets.filter((player) => player.coins >= STEAL_LIMIT);
  const coinTarget = targets.length ? pick(rng, targets.slice(0, Math.min(COUP_CANDIDATES, targets.length))) : null;
  if (actor.coins >= MUST_COUP_COINS) return coinTarget ? { id: "coup", targetId: coinTarget.id } : { id: "income" };
  if (actor.coins >= COUP_COST && coinTarget && chance(rng, HABIT.coupAtSeven)) return { id: "coup", targetId: coinTarget.id };
  if (game.reformation && game.treasuryReserve >= EMBEZZLE_WORTH_RESERVE && !has(ROLE_ID.duke) && chance(rng, HABIT.embezzle)) return { id: "embezzle" };
  if (actor.coins >= ASSASSINATE_COST && influence.length && chance(rng, has(ROLE_ID.assassin) ? HABIT.assassinateHolding : HABIT.assassinateWithout)) {
    // Aim at the rival least likely to hold a Contessa.
    // The table is the same for every rival, so the unseen copies are counted once for the whole comparison.
    const unseen = unseenCounts(game, actor);
    const guarded = (rival: PlayerState) => hasRoleProb(game, actor, rival, ROLE_ID.contessa, belief, unseen);
    const leastGuarded = [...influence].sort((a, b) => guarded(a) - guarded(b));
    return { id: "assassinate", targetId: leastGuarded[0].id };
  }
  if (has(ROLE_ID.duke) && chance(rng, HABIT.taxHolding)) return { id: "taxes" };
  if (rich.length && chance(rng, has(ROLE_ID.captain) ? HABIT.stealHolding : HABIT.stealWithout)) return { id: "steal", targetId: rich[0].id };
  if (has(ROLE_ID.ambassador) && (roles[0] === roles[1] || chance(rng, HABIT.exchangeHolding))) return { id: "exchange" };
  if (game.reformation && has(ROLE_ID.inquisitor)) {
    if (influence.length && chance(rng, HABIT.examine)) return { id: "examine", targetId: influence[0].id };
    if (chance(rng, HABIT.inquisitorExchange)) return { id: "exchange" };
  }
  const roll = rng();
  if (roll < BLUFF_ROLL.tax) return { id: "taxes" };
  if (roll < BLUFF_ROLL.assassinate && actor.coins >= ASSASSINATE_COST && influence.length) return { id: "assassinate", targetId: influence[0].id };
  if (roll < BLUFF_ROLL.steal && rich.length) return { id: "steal", targetId: rich[0].id };
  if (roll < BLUFF_ROLL.exchange && roles.length === FULL_HAND) return { id: "exchange" };
  if (game.reformation && actor.coins >= CONVERT_SELF_COST && chance(rng, HABIT.convertSelf)) return { id: "convertSelf" };
  return chance(rng, HABIT.foreignAid) ? { id: "foreignAid" } : { id: "income" };
}

/** Challenge when the claim is unlikely to be backed by a card; a certain bluff is always challenged. */
export function quickChallenge(game: GameState, responderId: string, belief: Belief, rng: Rng): boolean {
  const me = playerById(game, responderId);
  const context = game.challengeContext;
  const claimant = playerById(game, context === "block" ? game.pending?.blockerId : game.pending?.actorId);
  const role = game.challengeRole;
  if (!me || !claimant || !role || !context) return false;
  const holds = hasRoleProb(game, me, claimant, role, belief);
  const noise = (rng() - EVEN_ODDS) * CHALLENGE.noise;
  if (context === "embezzle") return holds > CHALLENGE.embezzle + noise;
  const aimedAtMe = game.pending?.action.targetId === responderId;
  let threshold: number = CHALLENGE.claim;
  if (game.pending?.action.id === "assassinate" && aimedAtMe) threshold = CHALLENGE.aimedAtMe;
  if (context === "block" && game.pending?.actorId === responderId) threshold = CHALLENGE.aimedAtMe;
  return holds < threshold + noise;
}

/** Block with a held card; otherwise bluff at the rates seen at a typical table. */
export function quickBlock(game: GameState, blockerId: string, rng: Rng): { choice: "block" | "allow"; role?: RoleId } {
  const me = playerById(game, blockerId);
  const roles = game.pending?.blockRoles ?? [];
  if (!me) return { choice: "allow" };
  const held = roles.find((role) => hidden(me).some((card) => card.role === role));
  if (held) return { choice: "block", role: held };
  const action = game.pending?.action.id;
  const nothingToLose = hiddenCount(me) === LAST_CARD;
  if (action === "assassinate" && (nothingToLose || chance(rng, BLUFFED_BLOCK.contessa))) return { choice: "block", role: ROLE_ID.contessa };
  if (action === "steal" && me.coins > 0 && roles.length && chance(rng, BLUFFED_BLOCK.steal)) return { choice: "block", role: pick(rng, roles) };
  if (action === "foreignAid" && chance(rng, BLUFFED_BLOCK.foreignAid)) return { choice: "block", role: ROLE_ID.duke };
  return { choice: "allow" };
}

/** Give up the least useful hidden card. */
export function quickLoss(game: GameState, playerId: string): number {
  const me = playerById(game, playerId)!;
  const slots = me.influence.map((card, index) => ({ card, index })).filter(({ card }) => !card.faceUp);
  slots.sort((a, b) => roleValue(a.card.role, game, me) - roleValue(b.card.role, game, me));
  return slots[0]?.index ?? 0;
}

/** Keep the most valuable distinct cards out of the hand plus the drawn ones. */
export function quickExchange(game: GameState, actorId: string): ExchangeSelection | null {
  const me = playerById(game, actorId)!;
  const kept = hidden(me).map((card) => card.role);
  const pool = [...kept, ...(game.pending?.draw ?? [])];
  if (!kept.length || pool.length < kept.length) return null;
  const sorted = [...pool].sort((a, b) => roleValue(b, game, me) - roleValue(a, game, me));
  const copies = new Map<RoleId, number>();
  for (const role of sorted) copies.set(role, (copies.get(role) ?? 0) + 1);
  const used = new Map<RoleId, number>();
  const keepRoles: RoleId[] = [];
  const take = (role: RoleId) => {
    used.set(role, (used.get(role) ?? 0) + 1);
    keepRoles.push(role);
  };
  for (const role of sorted) {
    if (keepRoles.length >= kept.length) break;
    if (!used.has(role)) take(role);
  }
  for (const role of sorted) {
    if (keepRoles.length >= kept.length) break;
    if ((used.get(role) ?? 0) < (copies.get(role) ?? 0)) take(role);
  }
  return { keepRoles };
}

/** As the Inquisitor: swap out a card that is valuable to its owner. */
export function quickExamine(game: GameState, actorId: string): "forceSwap" | "keep" {
  const role = game.pending?.examine?.role;
  const target = playerById(game, game.pending?.examine?.targetId);
  return role && target && roleValue(role, game, target) >= SWAP_WORTH ? "forceSwap" : "keep";
}

/** As the examined player: show the card that matters least. */
export function quickExamineCard(game: GameState, targetId: string): number {
  const me = playerById(game, targetId)!;
  const slots = me.influence.map((card, index) => ({ card, index })).filter(({ card }) => !card.faceUp);
  slots.sort((a, b) => roleValue(a.card.role, game, me) - roleValue(b.card.role, game, me));
  return slots[0]?.index ?? 0;
}
