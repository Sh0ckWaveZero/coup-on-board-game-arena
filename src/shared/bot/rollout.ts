import {
  ALL_ROLE_IDS,
  COUP_COST,
  MUST_COUP_COINS,
  answerChallenge,
  canTargetPlayer,
  chooseExamineCard,
  chooseInfluence,
  chooseStartingFaction,
  completeExchange,
  completeExamine,
  respondBlock,
  respondChallenge,
  respondEmbezzle,
  submitAction,
  type ActionId,
  type GameState,
  type RoleId,
} from "../engine";
import { UNKNOWN, applyEvent, unseenCounts, ROLE_COUNT, ROLE_INDEX, type Belief, type KnownCard } from "./belief";
import { EVEN_ODDS, ROLE_VALUE, alive, hidden, playerById, quickAction, quickBlock, quickChallenge, quickExamine, quickExamineCard, quickExchange, quickLoss, type Rng } from "./quick";

type Phase = GameState["phase"];

/** Evidence taken at face value when dealing a world. */
const FULL_TRUST = 1;
/** Rough strength of a card and of a coin when a cut-short simulation is scored by table strength. */
const CARD_STRENGTH = 2;
const COIN_STRENGTH = 0.25;

function takePoolRole(pool: number[], weightFor: (role: number) => number, rng: Rng): number | null {
  if (pool.length === 0) return null;
  const weights = pool.map(weightFor);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let index: number;
  if (total > 0 && Number.isFinite(total)) {
    let roll = rng() * total;
    index = 0;
    while (index < weights.length - 1 && roll >= weights[index]) {
      roll -= weights[index];
      index += 1;
    }
  } else {
    const sample = Math.floor(rng() * pool.length);
    index = Number.isFinite(sample) ? Math.max(0, Math.min(pool.length - 1, sample)) : 0;
  }
  return pool.splice(index, 1)[0] ?? null;
}

/** Hand-made copy: a simulation forks a state hundreds of times per decision. */
export function cloneGame(game: GameState): GameState {
  const pending = game.pending;
  return {
    players: game.players.map((player) => ({ ...player, influence: player.influence.map((card) => ({ ...card })) })),
    deck: game.deck.slice(),
    reformation: game.reformation,
    botDifficulty: game.botDifficulty,
    treasuryReserve: game.treasuryReserve,
    turnIndex: game.turnIndex,
    turnNumber: game.turnNumber,
    phase: game.phase,
    currentResponderId: game.currentResponderId,
    pending: pending
      ? {
          ...pending,
          action: { ...pending.action },
          blockRoles: pending.blockRoles ? pending.blockRoles.slice() : pending.blockRoles,
          draw: pending.draw ? pending.draw.slice() : pending.draw,
          examine: pending.examine ? { ...pending.examine } : pending.examine,
        }
      : null,
    challengeContext: game.challengeContext,
    challengeRole: game.challengeRole,
    challengeQueue: game.challengeQueue.slice(),
    challengeCursor: game.challengeCursor,
    currentChallenge: game.currentChallenge ? { ...game.currentChallenge } : null,
    blockQueue: game.blockQueue.slice(),
    blockCursor: game.blockCursor,
    loss: game.loss ? { ...game.loss } : null,
    winnerId: game.winnerId,
    claimHistory: Object.fromEntries(Object.entries(game.claimHistory ?? {}).map(([id, roles]) => [id, roles.slice()])),
    events: game.events ? game.events.slice() : game.events,
    log: [],
  };
}

/**
 * A world that looks exactly like the game to `viewerId`: rivals' hidden cards and the deck are
 * dealt from the copies nobody can see, more likely to give a player a role the more they seem
 * to hold it. Cards the viewer has seen privately are placed where they were seen.
 */
export function determinize(game: GameState, viewerId: string, belief: Belief, known: KnownCard[], rng: Rng, sharpness = FULL_TRUST): GameState {
  const sim = cloneGame(game);
  const viewer = playerById(sim, viewerId)!;
  const unseen = unseenCounts(sim, viewer);
  const pool: number[] = [];
  for (let role = 0; role < ROLE_COUNT; role += 1) for (let copy = 0; copy < unseen[role]; copy += 1) pool.push(role);
  for (const card of known) {
    const target = playerById(sim, card.targetId);
    const index = pool.indexOf(ROLE_INDEX[card.role]);
    if (target && index >= 0) {
      pool.splice(index, 1);
      target.influence[card.slotIndex] = { role: card.role, faceUp: false };
    }
  }

  const drawCount = sim.phase === "exchange" && sim.pending ? (sim.reformation ? 1 : 2) : 0;
  let unknownDrawCount = 0;
  if (drawCount > 0 && sim.pending) {
    const viewerDraw = sim.pending.draw;
    if (sim.pending.actorId === viewerId && Array.isArray(viewerDraw) && viewerDraw.length === drawCount) {
      sim.pending.draw = viewerDraw.slice();
      for (const role of viewerDraw) {
        const index = pool.indexOf(ROLE_INDEX[role]);
        if (index >= 0) pool.splice(index, 1);
      }
    } else {
      unknownDrawCount = drawCount;
    }
  }

  for (const player of sim.players) {
    if (player.id === viewerId) continue;
    const base = belief.row(player.id) * ROLE_COUNT;
    player.influence.forEach((card, slot) => {
      if (card.faceUp || known.some((item) => item.targetId === player.id && item.slotIndex === slot)) return;
      const role = takePoolRole(pool, (candidate) => (base >= 0 ? belief.weights[base + candidate] : UNKNOWN) ** sharpness, rng);
      if (role !== null) player.influence[slot] = { role: ALL_ROLE_IDS[role], faceUp: false };
    });
  }
  if (unknownDrawCount > 0 && sim.pending) {
    const sampledDraw: RoleId[] = [];
    for (let copy = 0; copy < unknownDrawCount; copy += 1) {
      const role = takePoolRole(pool, () => UNKNOWN, rng);
      if (role !== null) sampledDraw.push(ALL_ROLE_IDS[role]);
    }
    sim.pending.draw = sampledDraw;
  }
  const deck = pool.map((role) => ALL_ROLE_IDS[role]);
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  sim.deck = deck;
  return sim;
}

/** The legal move that changes the least, for when a policy proposes something the engine rejects. */
function safeStep(game: GameState, id: string): void {
  const me = playerById(game, id);
  const slot = me ? me.influence.findIndex((card) => !card.faceUp) : -1;
  switch (game.phase as Phase) {
    case "action": {
      const target = game.players.find((player) => canTargetPlayer(game, id, player.id));
      if (me && me.coins >= MUST_COUP_COINS && target) submitAction(game, id, { id: "coup", targetId: target.id });
      else submitAction(game, id, { id: "income" });
      break;
    }
    case "chooseFaction":
      chooseStartingFaction(game, id, "loyalist");
      break;
    case "challenge":
      respondChallenge(game, id, "pass");
      break;
    case "block":
      respondBlock(game, id, "allow");
      break;
    case "prove":
      answerChallenge(game, id, "decline");
      break;
    case "loseInfluence":
      chooseInfluence(game, id, Math.max(0, slot));
      break;
    case "exchange":
      completeExchange(game, id, null);
      break;
    case "examineSelect":
      if (slot >= 0) chooseExamineCard(game, id, slot);
      break;
    case "examine":
      completeExamine(game, id, "keep");
      break;
    case "embezzleResponse":
      respondEmbezzle(game, id, "concede");
      break;
    default:
      break;
  }
}

function step(game: GameState, belief: Belief, rng: Rng): void {
  const id = game.phase === "action" ? game.players[game.turnIndex]?.id : game.currentResponderId;
  if (!id) return;
  try {
    switch (game.phase as Phase) {
      case "chooseFaction":
        chooseStartingFaction(game, id, rng() < EVEN_ODDS ? "loyalist" : "reformist");
        break;
      case "action":
        submitAction(game, id, quickAction(game, id, belief, rng));
        break;
      case "challenge":
        respondChallenge(game, id, quickChallenge(game, id, belief, rng) ? "challenge" : "pass");
        break;
      case "block": {
        const decision = quickBlock(game, id, rng);
        respondBlock(game, id, decision.choice, decision.role ?? null);
        break;
      }
      case "prove": {
        const role = game.currentChallenge?.role as RoleId | undefined;
        const me = playerById(game, id);
        const slot = me && role ? me.influence.findIndex((card) => !card.faceUp && card.role === role) : -1;
        answerChallenge(game, id, slot >= 0 ? "prove" : "decline", slot >= 0 ? slot : null);
        break;
      }
      case "loseInfluence":
        chooseInfluence(game, id, quickLoss(game, id));
        break;
      case "exchange":
        completeExchange(game, id, quickExchange(game, id));
        break;
      case "examineSelect":
        chooseExamineCard(game, id, quickExamineCard(game, id));
        break;
      case "examine":
        completeExamine(game, id, quickExamine(game, id));
        break;
      case "embezzleResponse":
        respondEmbezzle(game, id, "show");
        break;
      default:
        break;
    }
  } catch {
    safeStep(game, id);
  }
}

function strength(game: GameState, player: { id: string; coins: number; influence: { role: RoleId; faceUp: boolean }[] }): number {
  const cards = player.influence.filter((card) => !card.faceUp);
  return cards.length * CARD_STRENGTH + Math.min(player.coins, COUP_COST) * COIN_STRENGTH + cards.reduce((sum, card) => sum + ROLE_VALUE[card.role], 0);
}

const square = (value: number) => value * value;

/** Share of the table's squared strength held by the viewer, used when a simulation is cut short. */
function horizonValue(game: GameState, viewerId: string): number {
  const me = playerById(game, viewerId);
  if (!me || !alive(me)) return 0;
  let total = 0;
  for (const player of game.players) {
    if (!alive(player)) continue;
    total += square(strength(game, player));
  }
  return total > 0 ? square(strength(game, me)) / total : 0;
}

/**
 * Play `game` to its end with the quick policy and report 1 when the viewer wins.
 * `cursor` is the event index the belief has already seen; the game is modified in place.
 */
export function rollout(game: GameState, viewerId: string, belief: Belief, rng: Rng, maxSteps: number, cursor = game.events?.length ?? 0): number {
  let steps = 0;
  while (game.phase !== "finished" && steps < maxSteps) {
    step(game, belief, rng);
    const events = game.events;
    if (events) {
      for (; cursor < events.length; cursor += 1) applyEvent(belief, events[cursor]);
      cursor = Math.min(cursor, events.length);
    }
    steps += 1;
  }
  if (game.phase === "finished") return game.winnerId === viewerId ? 1 : 0;
  return horizonValue(game, viewerId);
}

export type { ActionId };
