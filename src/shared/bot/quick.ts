import { ROLE_ID, canTargetPlayer, type ActionInput, type ExchangeSelection, type GameState, type PlayerState, type RoleId } from "../engine";
import { hasRoleProb, type Belief } from "./belief";

export type Rng = () => number;

/** Rough value of holding a role where a quick judgement is enough. */
export const ROLE_VALUE: Record<RoleId, number> = { duke: 1, assassin: 0.85, contessa: 0.9, captain: 0.8, inquisitor: 0.7, ambassador: 0.55 };

export const hidden = (player: PlayerState | undefined) => (player ? player.influence.filter((card) => !card.faceUp) : []);
export const alive = (player: PlayerState | undefined) => hidden(player).length > 0;
export const playerById = (game: GameState, id: string | null | undefined) => game.players.find((player) => player.id === id);

export function roleValue(role: RoleId, game: GameState, owner: PlayerState): number {
  const rivals = game.players.filter((player) => player.id !== owner.id && alive(player));
  const armed = rivals.some((rival) => rival.coins >= 3);
  let value = ROLE_VALUE[role];
  if (role === ROLE_ID.contessa && !armed) value *= 0.55;
  if (role === ROLE_ID.assassin && owner.coins < 3 && !armed) value *= 0.8;
  if ((role === ROLE_ID.ambassador || role === ROLE_ID.inquisitor) && rivals.length <= 1) value *= 1.2;
  return value;
}

const pick = <T,>(rng: Rng, list: T[]): T => list[Math.floor(rng() * list.length)];

/** Rivals the actor may target, most threatening first: by coins or by remaining influence. */
function threats(game: GameState, actorId: string, byCoins: boolean): PlayerState[] {
  return game.players
    .filter((player) => canTargetPlayer(game, actorId, player.id))
    .sort((a, b) => (byCoins ? b.coins - a.coins : hidden(b).length - hidden(a).length || b.coins - a.coins));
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
  const rich = targets.filter((player) => player.coins >= 2);
  const coinTarget = targets.length ? pick(rng, targets.slice(0, Math.min(2, targets.length))) : null;
  if (actor.coins >= 10) return coinTarget ? { id: "coup", targetId: coinTarget.id } : { id: "income" };
  if (actor.coins >= 7 && coinTarget && rng() < 0.8) return { id: "coup", targetId: coinTarget.id };
  if (game.reformation && game.treasuryReserve >= 2 && !has(ROLE_ID.duke) && rng() < 0.7) return { id: "embezzle" };
  if (actor.coins >= 3 && influence.length && (has(ROLE_ID.assassin) ? rng() < 0.55 : rng() < 0.1)) {
    const target = [...influence].sort((a, b) => hasRoleProb(game, actor, a, ROLE_ID.contessa, belief) - hasRoleProb(game, actor, b, ROLE_ID.contessa, belief))[0];
    return { id: "assassinate", targetId: target.id };
  }
  if (has(ROLE_ID.duke) && rng() < 0.85) return { id: "taxes" };
  if (rich.length && (has(ROLE_ID.captain) ? rng() < 0.6 : rng() < 0.13)) return { id: "steal", targetId: rich[0].id };
  if (has(ROLE_ID.ambassador) && (roles[0] === roles[1] || rng() < 0.35)) return { id: "exchange" };
  if (game.reformation && has(ROLE_ID.inquisitor)) {
    if (influence.length && rng() < 0.3) return { id: "examine", targetId: influence[0].id };
    if (rng() < 0.3) return { id: "exchange" };
  }
  const roll = rng();
  if (roll < 0.1) return { id: "taxes" };
  if (roll < 0.17 && actor.coins >= 3 && influence.length) return { id: "assassinate", targetId: influence[0].id };
  if (roll < 0.26 && rich.length) return { id: "steal", targetId: rich[0].id };
  if (roll < 0.3 && roles.length === 2) return { id: "exchange" };
  if (game.reformation && actor.coins >= 1 && rng() < 0.05) return { id: "convertSelf" };
  return rng() < 0.6 ? { id: "foreignAid" } : { id: "income" };
}

/** Challenge when the claim is unlikely to be backed by a card; a certain bluff is always challenged. */
export function quickChallenge(game: GameState, responderId: string, belief: Belief, rng: Rng): boolean {
  const me = playerById(game, responderId);
  const context = game.challengeContext;
  const claimant = playerById(game, context === "block" ? game.pending?.blockerId : game.pending?.actorId);
  const role = game.challengeRole;
  if (!me || !claimant || !role || !context) return false;
  const holds = hasRoleProb(game, me, claimant, role, belief);
  const noise = (rng() - 0.5) * 0.2;
  if (context === "embezzle") return holds > 0.52 + noise;
  let threshold = 0.47;
  if (game.pending?.action.id === "assassinate" && game.pending.action.targetId === responderId) threshold = 0.5;
  if (context === "block" && game.pending?.actorId === responderId) threshold = 0.5;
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
  if (action === "assassinate" && (hidden(me).length === 1 || rng() < 0.45)) return { choice: "block", role: ROLE_ID.contessa };
  if (action === "steal" && me.coins > 0 && roles.length && rng() < 0.15) return { choice: "block", role: pick(rng, roles) };
  if (action === "foreignAid" && rng() < 0.08) return { choice: "block", role: ROLE_ID.duke };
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
  return role && target && roleValue(role, game, target) >= 0.8 ? "forceSwap" : "keep";
}

/** As the examined player: show the card that matters least. */
export function quickExamineCard(game: GameState, targetId: string): number {
  const me = playerById(game, targetId)!;
  const slots = me.influence.map((card, index) => ({ card, index })).filter(({ card }) => !card.faceUp);
  slots.sort((a, b) => roleValue(a.card.role, game, me) - roleValue(b.card.role, game, me));
  return slots[0]?.index ?? 0;
}
