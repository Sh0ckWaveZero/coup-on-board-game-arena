import {
  ASSASSINATE_COST,
  CONVERT_OTHER_COST,
  CONVERT_SELF_COST,
  COUP_COST,
  MUST_COUP_COINS,
  ROLE_ID,
  canTargetPlayer,
  chooseInfluence,
  completeExchange,
  completeExamine,
  respondBlock,
  respondChallenge,
  submitAction,
  type ActionInput,
  type ExchangeSelection,
  type FactionId,
  type GameState,
  type RoleId,
} from "../engine";
import { hasRoleProb, ROLE_INDEX, unseenCounts } from "./belief";
import { chooseOption, type Option } from "./decide";
import { EVEN_ODDS, alive, hidden, hiddenCount, playerById, quickExamineCard, quickLoss, type Rng } from "./quick";

/** How many rivals are weighed as targets: the richest, and those with the most influence left. */
const COIN_TARGETS_CONSIDERED = 3;
const INFLUENCE_TARGETS_CONSIDERED = 2;

/** Every move a player may declare now, as (action, target) pairs. */
function legalActions(game: GameState, actorId: string): ActionInput[] {
  const actor = playerById(game, actorId)!;
  const rivals = game.players.filter((player) => canTargetPlayer(game, actorId, player.id));
  const byCoins = [...rivals].sort((a, b) => b.coins - a.coins).slice(0, COIN_TARGETS_CONSIDERED);
  const byInfluence = [...rivals].sort((a, b) => hiddenCount(b) - hiddenCount(a) || b.coins - a.coins).slice(0, INFLUENCE_TARGETS_CONSIDERED);
  const targets = [...new Set([...byCoins, ...byInfluence].map((player) => player.id))];
  const list: ActionInput[] = [];
  if (actor.coins >= MUST_COUP_COINS) return targets.map((targetId) => ({ id: "coup", targetId }));
  list.push({ id: "income" }, { id: "foreignAid" }, { id: "taxes" }, { id: "exchange" });
  for (const targetId of targets) {
    if (actor.coins >= COUP_COST) list.push({ id: "coup", targetId });
    if (actor.coins >= ASSASSINATE_COST) list.push({ id: "assassinate", targetId });
    if (playerById(game, targetId)!.coins > 0) list.push({ id: "steal", targetId });
    if (game.reformation) {
      list.push({ id: "examine", targetId });
      if (actor.coins >= CONVERT_OTHER_COST) list.push({ id: "convertOther", targetId });
    }
  }
  if (game.reformation) {
    list.push({ id: "embezzle" });
    if (actor.coins >= CONVERT_SELF_COST) list.push({ id: "convertSelf" });
  }
  return list;
}

/** Looked up on every call so a seeded Math.random (tests, simulations) drives the bots too. */
const rng: Rng = () => Math.random();

export function botChooseAction(game: GameState, actorId: string): ActionInput {
  const options = legalActions(game, actorId);
  if (options.length <= 1) return options[0] ?? { id: "income" };
  return chooseOption(
    game,
    actorId,
    options.map((action) => ({ value: action, apply: (sim) => submitAction(sim, actorId, action) })),
    game.botDifficulty,
    rng,
  );
}

export function botShouldChallenge(game: GameState, responderId: string): boolean {
  const me = playerById(game, responderId);
  const role = game.challengeRole;
  const embezzle = game.challengeContext === "embezzle";
  if (me && role && !embezzle && unseenCounts(game, me)[ROLE_INDEX[role]] === 0) return true;
  if (me && embezzle && unseenCounts(game, me)[ROLE_INDEX.duke] === 0) return false;
  return chooseOption(
    game,
    responderId,
    [
      { value: false, apply: (sim) => respondChallenge(sim, responderId, "pass") },
      { value: true, apply: (sim) => respondChallenge(sim, responderId, "challenge") },
    ],
    game.botDifficulty,
    rng,
  );
}

export function botChooseBlock(game: GameState, blockerId: string): { choice: "block" | "allow"; role?: RoleId } {
  const me = playerById(game, blockerId);
  const roles = game.pending?.blockRoles ?? [];
  if (!me) return { choice: "allow" };
  const held = roles.find((role) => hidden(me).some((card) => card.role === role));
  if (held) return { choice: "block", role: held };
  const lastCard = hiddenCount(me) === 1;
  // With the last card at stake, a Contessa bluff costs nothing the assassination would not take anyway.
  if (game.pending?.action.id === "assassinate" && game.pending.action.targetId === blockerId && lastCard) {
    return { choice: "block", role: ROLE_ID.contessa };
  }
  type Decision = { choice: "block" | "allow"; role?: RoleId };
  const block = (role: RoleId): Option<Decision> => ({ value: { choice: "block", role }, apply: (sim) => respondBlock(sim, blockerId, "block", role) });
  const options: Option<Decision>[] = [{ value: { choice: "allow" }, apply: (sim) => respondBlock(sim, blockerId, "allow") }, ...roles.map(block)];
  return chooseOption(game, blockerId, options, game.botDifficulty, rng);
}

/** Proving a true claim is free: the challenger loses a card and the proved card is replaced. */
export function botChooseProof(game: GameState, claimantId: string): { decision: "prove" | "decline"; slotIndex?: number } {
  const claimant = playerById(game, claimantId);
  const role = game.currentChallenge?.role;
  const slotIndex = claimant && role ? claimant.influence.findIndex((card) => !card.faceUp && card.role === role) : -1;
  return slotIndex >= 0 ? { decision: "prove", slotIndex } : { decision: "decline" };
}

export function botChooseLoss(game: GameState, playerId: string): number {
  const me = playerById(game, playerId);
  const slots = me ? me.influence.map((card, index) => index).filter((index) => !me.influence[index].faceUp) : [];
  if (slots.length <= 1) return quickLoss(game, playerId);
  return chooseOption(
    game,
    playerId,
    slots.map((index) => ({ value: index, apply: (sim) => chooseInfluence(sim, playerId, index) })),
    game.botDifficulty,
    rng,
  );
}

export function botChooseExchange(game: GameState, actorId: string): ExchangeSelection | null {
  const me = playerById(game, actorId);
  const kept = me ? hidden(me).map((card) => card.role) : [];
  const pool = [...kept, ...(game.pending?.draw ?? [])];
  if (!kept.length || pool.length < kept.length) return null;
  const selections: RoleId[][] = [];
  if (kept.length === 1) {
    for (const role of pool) selections.push([role]);
  } else {
    for (let i = 0; i < pool.length; i += 1) {
      for (let j = i; j < pool.length; j += 1) selections.push([pool[i], pool[j]]);
    }
  }
  const unique = selections.filter((pair, index) => selections.findIndex(([a, b]) => a === pair[0] && b === pair[1]) === index);
  if (unique.length <= 1) return unique.length ? { keepRoles: unique[0] } : null;
  return { keepRoles: chooseOption(game, actorId, unique.map((roles) => ({ value: roles, apply: (sim) => completeExchange(sim, actorId, { keepRoles: roles }) })), game.botDifficulty, rng) };
}

export function botChooseExamine(game: GameState, actorId: string): "forceSwap" | "keep" {
  if (!game.pending?.examine) return "keep";
  const decision = chooseOption(
    game,
    actorId,
    [
      { value: "keep" as const, apply: (sim) => completeExamine(sim, actorId, "keep") },
      { value: "forceSwap" as const, apply: (sim) => completeExamine(sim, actorId, "forceSwap") },
    ],
    game.botDifficulty,
    rng,
  );
  return decision;
}

export function botChooseExamineCard(game: GameState, targetId: string): number {
  return quickExamineCard(game, targetId);
}

/** Only reached without a Duke. Showing replaces the hand but takes the Reserve and costs the challenger a card. */
export function botChooseEmbezzleResponse(_game: GameState, _actorId: string): "concede" | "show" {
  return "show";
}

/** Factions alternate from the chooser, so the label decides nothing; pick one at random. */
export function botChooseStartingFaction(_game: GameState, _playerId: string): FactionId {
  return rng() < EVEN_ODDS ? "loyalist" : "reformist";
}

export { hasRoleProb, alive };
