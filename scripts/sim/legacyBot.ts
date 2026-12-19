/**
 * The bots as they were before the belief-driven rewrite (fixed thresholds and dice rolls).
 * Kept only as the sparring partner for `bun run sim`; nothing in the app imports it.
 */
import { canTargetPlayer, roleCopiesCount, type ActionId, type ActionInput, type ExchangeSelection, type FactionId, type GameState, type PlayerState, type RoleId } from "../../src/shared/engine";

const hiddenCards = (player: PlayerState) => player.influence.filter((card) => !card.faceUp);
const alive = (player: PlayerState | undefined): boolean => Boolean(player && hiddenCards(player).length > 0);
const playerById = (game: { players: PlayerState[] }, id: string | null | undefined): PlayerState | undefined =>
  game.players.find((player) => player.id === id);

function unknownRoleCopies(game: GameState, observer: PlayerState, role: RoleId): number {
  const totalCopies = roleCopiesCount(game.players.length);
  let known = 0;
  for (const player of game.players) {
    for (const card of player.influence) {
      if (card.role === role && (card.faceUp || player.id === observer.id)) known += 1;
    }
  }
  return Math.max(0, totalCopies - known);
}

function publicDeadRoleCopies(game: GameState, role: RoleId): number {
  let dead = 0;
  for (const player of game.players) {
    for (const card of player.influence) {
      if (card.faceUp && card.role === role) dead += 1;
    }
  }
  return dead;
}

function botPersonalityBias(name: string): { challenge: number; bluff: number } {
  const key = name.toLowerCase();
  if (key.includes("morrow") || key.includes("rook") || key.includes("corvin")) return { challenge: 0.08, bluff: -0.02 };
  if (key.includes("vela") || key.includes("nyx") || key.includes("iris")) return { challenge: -0.02, bluff: 0.1 };
  return { challenge: 0.03, bluff: 0.03 };
}

function scoreRoleUtility(game: GameState, ownerId: string, role: RoleId): number {
  const rivalsThreat = game.players.some((p) => p.id !== ownerId && alive(p) && p.coins >= 3);
  const aliveCount = game.players.filter(alive).length;
  switch (role) {
    case "duke":
      return 92;
    case "contessa":
      return rivalsThreat ? 86 : 42;
    case "captain":
      return aliveCount <= 3 ? 82 : 76;
    case "assassin":
      return 74;
    case "inquisitor":
      return 70;
    case "ambassador":
      return aliveCount <= 2 ? 48 : 65;
  }
}

function hardBotTarget(game: GameState, actorId: string, actionId: ActionId): string | null {
  const candidates = game.players.filter((player) => canTargetPlayer(game, actorId, player.id));
  if (!candidates.length) return null;
  const claims = game.claimHistory ?? {};
  const scored = candidates.map((player) => {
    const cardsLeft = hiddenCards(player).length;
    const rivalClaims = claims[player.id] ?? [];
    let score = player.coins * 3 + (cardsLeft === 2 ? 8 : 14);
    if (player.coins >= 7) score += 28;
    if (actionId === "steal") {
      score += Math.min(2, player.coins) * 20 + player.coins * 2;
      if (player.coins === 0) score -= 60;
      if (rivalClaims.includes("captain") || rivalClaims.includes("ambassador") || rivalClaims.includes("inquisitor")) {
        score -= 14;
      }
    } else if (actionId === "assassinate") {
      if (rivalClaims.includes("contessa") && candidates.length > 1) score -= 18;
      if (cardsLeft === 1) score += 16;
    } else if (actionId === "coup") {
      if (player.coins >= 7) score += 24;
      if (cardsLeft === 1) score += 10;
    }
    return { id: player.id, score };
  });
  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, Math.min(2, scored.length));
  return scored[0].score - (top[1]?.score ?? -999) > 16 ? scored[0].id : top[Math.floor(Math.random() * top.length)].id;
}

function botTarget(game: GameState, actorId: string, preference: "coins" | "influence" = "coins"): string | null {
  const candidates = game.players.filter((player) => canTargetPlayer(game, actorId, player.id));
  if (!candidates.length) return null;
  candidates.sort((a, b) => (preference === "coins" ? b.coins - a.coins : hiddenCards(b).length - hiddenCards(a).length));
  const top = candidates.slice(0, Math.min(2, candidates.length));
  return top[Math.floor(Math.random() * top.length)].id;
}

export function botChooseAction(game: GameState, actorId: string): ActionInput {
  const actor = playerById(game, actorId);
  if (!actor) return { id: "income" };
  const roles = hiddenCards(actor).map((card) => card.role);
  const has = (role: RoleId) => roles.includes(role);
  if (game.botDifficulty === "hard") {
    const bias = botPersonalityBias(actor.name);
    const coupTarget = hardBotTarget(game, actorId, "coup");
    if (actor.coins >= 10 && coupTarget) return { id: "coup", targetId: coupTarget };
    const topThreat = coupTarget ? playerById(game, coupTarget) : null;
    if (actor.coins >= 7 && coupTarget && ((topThreat?.coins ?? 0) >= 7 || (topThreat && hiddenCards(topThreat).length === 1) || Math.random() < 0.86)) {
      return { id: "coup", targetId: coupTarget };
    }
    if (game.reformation && game.treasuryReserve >= 2 && !has("duke") && Math.random() < 0.72) {
      return { id: "embezzle" };
    }
    const assTarget = hardBotTarget(game, actorId, "assassinate");
    if (actor.coins >= 3 && assTarget && (has("assassin") || Math.random() < 0.16 + bias.bluff)) {
      return { id: "assassinate", targetId: assTarget };
    }
    if (has("duke")) return { id: "taxes" };
    const stealTarget = hardBotTarget(game, actorId, "steal");
    const stealTargetPlayer = stealTarget ? playerById(game, stealTarget) : null;
    if (stealTarget && (stealTargetPlayer?.coins ?? 0) >= 2 && (has("captain") || Math.random() < 0.24 + bias.bluff)) {
      return { id: "steal", targetId: stealTarget };
    }
    if (game.reformation && has("inquisitor")) {
      const exTarget = hardBotTarget(game, actorId, "examine");
      if (exTarget && Math.random() < 0.55) return { id: "examine", targetId: exTarget };
      if (roles.length === 2 && roles[0] === roles[1]) return { id: "exchange" };
    }
    if (has("ambassador") && roles.length === 2 && roles[0] === roles[1]) return { id: "exchange" };
    const claimedRoles = game.claimHistory?.[actorId] ?? [];
    if (claimedRoles.includes("duke") && Math.random() < 0.45 + bias.bluff) return { id: "taxes" };
    const totalCopies = roleCopiesCount(game.players.length);
    const allDukesDead = publicDeadRoleCopies(game, "duke") >= totalCopies;
    if (allDukesDead || (actor.coins < 3 && Math.random() < 0.48)) return { id: "foreignAid" };
    if (has("ambassador") || has("inquisitor")) return { id: "exchange" };
    if (!claimedRoles.length && Math.random() < 0.22 + bias.bluff) return { id: "taxes" };
    return { id: "income" };
  }
  const target = botTarget(game, actorId, actor.coins < 4 ? "coins" : "influence");
  if (actor.coins >= 10 && target) return { id: "coup", targetId: target };
  if (actor.coins >= 7 && target && Math.random() < 0.65) return { id: "coup", targetId: target };
  if (game.reformation && game.treasuryReserve > 0 && Math.random() < 0.45) return { id: "embezzle" };
  if (actor.coins >= 3 && target && (has("assassin") || Math.random() < 0.23)) return { id: "assassinate", targetId: target };
  if (game.reformation && target && has("inquisitor") && Math.random() < 0.35) return { id: "examine", targetId: target };
  if (target && (has("captain") || Math.random() < 0.3)) return { id: "steal", targetId: target };
  if (has("duke") || Math.random() < 0.24) return { id: "taxes" };
  if ((has("ambassador") || has("inquisitor")) && Math.random() < 0.5) return { id: "exchange" };
  if (game.reformation && actor.coins >= 1 && Math.random() < 0.12) return { id: "convertSelf" };
  if (actor.coins < 2 && Math.random() < 0.55) return { id: "foreignAid" };
  return { id: "income" };
}

export function botChooseStartingFaction(_game: GameState, _playerId: string): FactionId {
  return Math.random() < 0.5 ? "loyalist" : "reformist";
}

export function botChooseExamine(game: GameState, _actorId: string): "forceSwap" | "keep" {
  const role = game.pending?.examine?.role;
  if (role === "duke" || role === "assassin" || role === "contessa") return "forceSwap";
  if (game.botDifficulty === "hard" && role === "captain") return "forceSwap";
  return Math.random() < 0.45 ? "forceSwap" : "keep";
}

export function botChooseExamineCard(game: GameState, targetId: string): number {
  return playerById(game, targetId)?.influence.findIndex((card) => !card.faceUp) ?? -1;
}

export function botChooseEmbezzleResponse(_game: GameState, _actorId: string): "concede" | "show" {
  return "show";
}

export function botShouldChallenge(game: GameState, responderId: string): boolean {
  const responder = playerById(game, responderId);
  if (!responder || game.phase === "prove") return false;
  if (game.challengeContext === "block" && game.pending?.blockerId === responderId) return false;
  if (game.pending?.action.id === "coup") return false;
  const actorId = game.challengeContext === "block" ? game.pending?.blockerId : game.pending?.actorId;
  const actor = playerById(game, actorId);
  if (!actor || !game.challengeRole) return false;

  if (game.botDifficulty === "hard") {
    const unknown = unknownRoleCopies(game, responder, game.challengeRole);
    // Card-counting guarantee: zero unseen copies exist outside our hand / revealed pile!
    if (unknown <= 0) return true;
    const bias = botPersonalityBias(responder.name);
    const myCards = hiddenCards(responder).length;
    const actorClaims = game.claimHistory?.[actor.id] ?? [];
    let chance = game.challengeContext === "block" ? 0.14 : 0.16;
    chance += bias.challenge;
    if (unknown === 1) chance += 0.24;
    if (actorClaims.length >= 3) chance += 0.18;
    if (actor.influence.some((card) => card.faceUp && card.role === game.challengeRole)) chance += 0.12;
    if (game.challengeContext === "block" && game.pending?.action.id === "assassinate" && game.pending.actorId === responderId) {
      chance += hiddenCards(actor).length === 1 ? 0.2 : 0.08;
    }
    if (game.pending?.action.id === "assassinate" && game.pending.action.targetId === responderId) chance += 0.1;
    if (myCards === 1 && !(game.challengeContext === "block" && game.pending?.actorId === responderId)) chance -= 0.09;
    return Math.random() < Math.min(0.82, Math.max(0.05, chance));
  }

  let chance = game.challengeContext === "block" ? 0.16 : 0.18;
  if (actor.influence.some((card) => card.faceUp && card.role === game.challengeRole)) chance += 0.1;
  if (game.pending?.action.id === "assassinate") chance += 0.08;
  if (game.pending?.action.id === "taxes" && actor.coins >= 6) chance += 0.06;
  if (game.challengeContext === "block" && game.pending?.action.id === "foreignAid") chance += 0.05;
  if (hiddenCards(responder).length === 1) chance -= 0.07;
  return Math.random() < Math.max(0.04, chance);
}

export function botChooseBlock(game: GameState, blockerId: string): { choice: "block" | "allow"; role?: RoleId } {
  const player = playerById(game, blockerId);
  const blockRoles = game.pending?.blockRoles ?? [];
  if (!player) return { choice: "allow" };
  const matchingRole = blockRoles.find((role) => hiddenCards(player).some((card) => card.role === role));
  if (matchingRole) return { choice: "block", role: matchingRole };
  if (game.botDifficulty === "hard") {
    const bias = botPersonalityBias(player.name);
    // Survival bluff: if Assassinate targets our final hidden card, blocking with Contessa is always better than accepting death!
    if (game.pending?.action.id === "assassinate" && game.pending.action.targetId === blockerId && hiddenCards(player).length === 1) {
      return { choice: "block", role: "contessa" };
    }
    if (game.pending?.action.id === "steal" && hiddenCards(player).length === 2 && blockRoles.length > 0 && Math.random() < 0.16 + bias.bluff) {
      return { choice: "block", role: blockRoles[blockRoles.length - 1] };
    }
    const dukeAlreadyClaimed = (game.claimHistory?.[blockerId] ?? []).includes("duke");
    if (game.pending?.action.id === "foreignAid" && unknownRoleCopies(game, player, "duke") > 0) {
      if (Math.random() < (dukeAlreadyClaimed ? 0.34 : 0.12) + bias.bluff) return { choice: "block", role: "duke" };
    }
    return { choice: "allow" };
  }
  if (game.pending?.action.id === "foreignAid" && Math.random() < 0.14) return { choice: "block", role: "duke" };
  return { choice: "allow" };
}

export function botChooseProof(game: GameState, claimantId: string): { decision: "prove" | "decline"; slotIndex?: number } {
  const claimant = playerById(game, claimantId);
  if (!claimant || !game.currentChallenge) return { decision: "decline" };
  const matchingIndex = claimant.influence.findIndex((card) => !card.faceUp && card.role === game.currentChallenge?.role);
  if (matchingIndex >= 0) return { decision: "prove", slotIndex: matchingIndex };
  return { decision: "decline" };
}

export function botChooseLoss(game: GameState, playerId: string): number {
  const player = playerById(game, playerId);
  if (!player) return -1;
  const choices = player.influence.map((card, index) => ({ card, index })).filter(({ card }) => !card.faceUp);
  if (game.botDifficulty === "hard" && choices.length > 1) {
    choices.sort((a, b) => scoreRoleUtility(game, playerId, a.card.role) - scoreRoleUtility(game, playerId, b.card.role));
    return choices[0].index;
  }
  return choices[Math.floor(Math.random() * choices.length)]?.index ?? -1;
}

export function botChooseExchange(game: GameState, actorId: string): ExchangeSelection | null {
  const actor = playerById(game, actorId);
  if (!actor) return null;
  const hidden = actor.influence.map((card, index) => ({ card, index })).filter(({ card }) => !card.faceUp);
  const drawn = game.pending?.draw ?? [];
  if (!hidden.length || !drawn.length) return null;
  if (game.botDifficulty === "hard") {
    const pool: RoleId[] = [...hidden.map(({ card }) => card.role), ...drawn];
    pool.sort((a, b) => scoreRoleUtility(game, actorId, b) - scoreRoleUtility(game, actorId, a));
    const poolCounts = new Map<RoleId, number>();
    for (const role of pool) poolCounts.set(role, (poolCounts.get(role) ?? 0) + 1);
    const keepRoles: RoleId[] = [];
    const seen = new Set<RoleId>();
    const keptCounts = new Map<RoleId, number>();
    for (const role of pool) {
      if (keepRoles.length >= hidden.length) break;
      if (!seen.has(role)) {
        seen.add(role);
        keepRoles.push(role);
        keptCounts.set(role, 1);
      }
    }
    for (const role of pool) {
      if (keepRoles.length >= hidden.length) break;
      if ((keptCounts.get(role) ?? 0) < (poolCounts.get(role) ?? 0)) {
        keepRoles.push(role);
        keptCounts.set(role, (keptCounts.get(role) ?? 0) + 1);
      }
    }
    return { keepRoles };
  }
  const currentRoles = new Set(hidden.map(({ card }) => card.role));
  const preferred = drawn.findIndex((role) => !currentRoles.has(role));
  return preferred >= 0 ? { drawnIndex: preferred, replaceIndex: hidden[0].index } : null;
}
