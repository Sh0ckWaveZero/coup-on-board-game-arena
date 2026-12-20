import { describe, expect, test } from "bun:test";
import {
  ALL_ROLE_IDS,
  REFORMATION_ROLE_IDS,
  ROLE_IDS,
  answerChallenge,
  chooseInfluence,
  createGame,
  roleCopiesCount,
  respondChallenge,
  submitAction,
  type GameState,
  type RoleId,
} from "../src/shared/engine";
import { buildBelief, hasRoleProb, knownCards, ROLE_COUNT, ROLE_INDEX, unseenCounts } from "../src/shared/bot/belief";
import { determinize } from "../src/shared/bot/rollout";
import { pushEvent } from "../src/shared/events";

const definitions = Array.from({ length: 4 }, (_, index) => ({ id: `p${index}`, name: `Player ${index + 1}`, isBot: true }));
const player = (game: GameState, id: string) => game.players.find((item) => item.id === id)!;
const setHand = (game: GameState, id: string, roles: RoleId[]) => {
  player(game, id).influence = roles.map((role) => ({ role, faceUp: false }));
};
const fresh = () => createGame(definitions, "p0", () => 0.5);
const weight = (game: GameState, id: string, role: RoleId) => buildBelief(game).weights[buildBelief(game).row(id) * 6 + ROLE_INDEX[role]];

function replaceCardKeepingTotals(game: GameState, playerId: string, slotIndex: number, role: RoleId): void {
  const target = player(game, playerId);
  const current = target.influence[slotIndex];
  if (current.role === role) return;
  const otherCard = game.players
    .filter((item) => item.id !== playerId)
    .flatMap((item) => item.influence.map((card) => ({ card, owner: item })))
    .find(({ card }) => card.role === role);
  if (otherCard) {
    otherCard.card.role = current.role;
    current.role = role;
    return;
  }
  const deckIndex = game.deck.indexOf(role);
  if (deckIndex >= 0) {
    game.deck[deckIndex] = current.role;
    current.role = role;
    return;
  }
  throw new Error(`No ${role} card available to swap.`);
}

function roleTotals(game: GameState): Record<RoleId, number> {
  const totals = Object.fromEntries(ALL_ROLE_IDS.map((role) => [role, 0])) as Record<RoleId, number>;
  for (const item of game.players) for (const card of item.influence) totals[card.role] += 1;
  for (const role of game.deck) totals[role] += 1;
  for (const role of game.pending?.draw ?? []) totals[role] += 1;
  return totals;
}

function exchangeGame(reformation: boolean): { game: GameState; drawn: RoleId[] } {
  const game = createGame(definitions, "p0", () => 0.5, { reformation });
  const drawCount = reformation ? 1 : 2;
  const drawn = Array.from({ length: drawCount }, () => game.deck.pop()!);
  game.pending = { actorId: "p0", action: { id: "exchange" }, draw: drawn.slice() };
  game.phase = "exchange";
  game.currentResponderId = "p0";
  return { game, drawn };
}

describe("bot belief tracking", () => {
  test("a declined proof rules the role out until the hand changes", () => {
    const game = fresh();
    setHand(game, "p0", ["captain", "ambassador"]);
    submitAction(game, "p0", { id: "taxes" });
    respondChallenge(game, "p1", "challenge");
    answerChallenge(game, "p0", "decline");
    chooseInfluence(game, "p0", 0);
    expect(weight(game, "p0", "duke")).toBe(0);
    pushEvent(game, { type: "exchange", playerId: "p0", swapped: 2 });
    expect(weight(game, "p0", "duke")).toBe(1);
  });

  test("a proved claim returns to neutral because the card is replaced", () => {
    const game = fresh();
    setHand(game, "p0", ["duke", "captain"]);
    submitAction(game, "p0", { id: "taxes" });
    expect(weight(game, "p0", "duke")).toBeGreaterThan(3);
    respondChallenge(game, "p1", "challenge");
    answerChallenge(game, "p0", "prove", 0);
    expect(weight(game, "p0", "duke")).toBe(1);
  });

  test("repeated claims and blocks accumulate evidence", () => {
    const game = fresh();
    pushEvent(game, { type: "claim", playerId: "p2", role: "captain", kind: "block", action: "steal" });
    pushEvent(game, { type: "claim", playerId: "p2", role: "captain", kind: "action", action: "steal" });
    pushEvent(game, { type: "claim", playerId: "p3", role: "contessa", kind: "block", action: "assassinate" });
    expect(weight(game, "p2", "captain")).toBe(10);
    expect(weight(game, "p3", "contessa")).toBe(2);
  });

  test("allowing an action is evidence against the roles that could have blocked it", () => {
    const game = fresh();
    pushEvent(game, { type: "allow", playerId: "p2", action: "foreignAid", targetCoins: 3 });
    pushEvent(game, { type: "allow", playerId: "p3", action: "assassinate", targetCoins: 3 });
    pushEvent(game, { type: "allow", playerId: "p1", action: "steal", targetCoins: 0 });
    expect(weight(game, "p2", "duke")).toBeCloseTo(0.3, 9);
    expect(weight(game, "p3", "contessa")).toBeCloseTo(0.08, 9);
    expect(weight(game, "p1", "captain")).toBe(1);
  });

  test("card counting: a role with no unseen copies cannot be held", () => {
    const game = fresh();
    setHand(game, "p1", ["duke", "duke"]);
    setHand(game, "p2", ["contessa", "duke"]);
    player(game, "p2").influence[1].faceUp = true;
    const viewer = player(game, "p1");
    expect(unseenCounts(game, viewer)[ROLE_INDEX.duke]).toBe(0);
    expect(hasRoleProb(game, viewer, player(game, "p0"), "duke", buildBelief(game))).toBe(0);
    expect(hasRoleProb(game, viewer, player(game, "p3"), "contessa", buildBelief(game))).toBeGreaterThan(0.3);
  });

  test("unseen counts include only the active 5-role deck for every player count", () => {
    for (const reformation of [false, true]) {
      const activeRoles = reformation ? REFORMATION_ROLE_IDS : ROLE_IDS;
      const activeRoleSet = new Set<RoleId>(activeRoles);
      for (let count = 2; count <= 10; count += 1) {
        const game = createGame(
          Array.from({ length: count }, (_, index) => ({ id: `p${index}`, name: `Player ${index + 1}` })),
          "p0",
          () => 0.5,
          { reformation },
        );
        const viewer = player(game, "p0");
        const counts = unseenCounts(game, viewer);
        for (const role of ALL_ROLE_IDS) {
          const viewerCopies = viewer.influence.filter((card) => card.role === role).length;
          const expected = activeRoleSet.has(role) ? roleCopiesCount(count) - viewerCopies : 0;
          expect(counts[ROLE_INDEX[role]]).toBe(expected);
        }
      }
    }
  });

  test("neutral two-card role probability is 2/N when one copy is unseen", () => {
    const game = fresh();
    replaceCardKeepingTotals(game, "p0", 0, "duke");
    replaceCardKeepingTotals(game, "p0", 1, "duke");
    const viewer = player(game, "p0");
    const unseen = unseenCounts(game, viewer);
    const total = unseen.reduce((sum, count) => sum + count, 0);
    expect(unseen[ROLE_INDEX.duke]).toBe(1);
    expect(hasRoleProb(game, viewer, player(game, "p1"), "duke", buildBelief(game))).toBeCloseTo(2 / total, 12);
  });

  test("two-card role probability uses weighted sampling without replacement", () => {
    const game = fresh();
    replaceCardKeepingTotals(game, "p0", 0, "duke");
    replaceCardKeepingTotals(game, "p0", 1, "duke");
    const viewer = player(game, "p0");
    const target = player(game, "p1");
    const belief = buildBelief(game);
    const row = belief.row(target.id);
    const roleWeights: Record<RoleId, number> = {
      duke: 2.5,
      assassin: 0.5,
      captain: 1.7,
      ambassador: 0.8,
      inquisitor: 1.2,
      contessa: 1.3,
    };
    for (const role of ALL_ROLE_IDS) belief.set(row, ROLE_INDEX[role], roleWeights[role]);
    const unseen = unseenCounts(game, viewer);
    const total = unseen.reduce((sum, count, index) => sum + count * belief.weights[row * ROLE_COUNT + index], 0);
    const wantedWeight = unseen[ROLE_INDEX.duke] * roleWeights.duke;
    let expected = wantedWeight / total;
    for (const role of ALL_ROLE_IDS) {
      if (role === "duke" || unseen[ROLE_INDEX[role]] === 0) continue;
      const otherWeight = roleWeights[role];
      const missFirstWithRole = unseen[ROLE_INDEX[role]] * otherWeight / total;
      expected += missFirstWithRole * wantedWeight / (total - otherWeight);
    }
    expect(hasRoleProb(game, viewer, target, "duke", belief)).toBeCloseTo(expected, 12);
  });

  test("weighted probability stays finite when only the wanted role has weight", () => {
    const game = fresh();
    const viewer = player(game, "p0");
    const target = player(game, "p1");
    const belief = buildBelief(game);
    const row = belief.row(target.id);
    for (let role = 0; role < ROLE_COUNT; role += 1) belief.set(row, role, role === ROLE_INDEX.duke ? 1 : 0);
    expect(hasRoleProb(game, viewer, target, "duke", belief)).toBe(1);
  });

  test("determinize preserves per-role totals when all belief weights are zero", () => {
    const game = fresh();
    const belief = buildBelief(game);
    belief.weights.fill(0);
    const sim = determinize(game, "p0", belief, [], () => 0.73);
    expect(roleTotals(sim)).toEqual(roleTotals(game));
    expect(roleTotals(sim).inquisitor).toBe(0);
  });

  test("determinize accounts for the exchange draw without exposing it to other viewers", () => {
    for (const reformation of [false, true]) {
      const { game, drawn } = exchangeGame(reformation);
      const expectedTotals = roleTotals(game);
      const actorView = determinize(game, "p0", buildBelief(game), [], () => 0.37);
      expect(actorView.pending?.draw).toEqual(drawn);
      expect(roleTotals(actorView)).toEqual(expectedTotals);

      const belief = buildBelief(game);
      belief.weights.fill(0);
      const otherViews = Array.from({ length: 20 }, (_, index) =>
        determinize(game, "p1", belief, [], () => (index + 1) / 21),
      );
      expect(otherViews.some((sim) => JSON.stringify(sim.pending?.draw) !== JSON.stringify(drawn))).toBe(true);
      for (const sim of otherViews) {
        expect(sim.pending?.draw).toHaveLength(reformation ? 1 : 2);
        expect(roleTotals(sim)).toEqual(expectedTotals);
      }
    }
  });

  test("a card seen with Examine stays known until that slot is replaced", () => {
    const game = fresh();
    pushEvent(game, { type: "examine", actorId: "p0", targetId: "p2", slotIndex: 1, role: "assassin", forcedSwap: false });
    pushEvent(game, { type: "examine", actorId: "p1", targetId: "p3", slotIndex: 0, role: "duke", forcedSwap: true });
    expect(knownCards(game, "p0")).toEqual([{ targetId: "p2", slotIndex: 1, role: "assassin" }]);
    pushEvent(game, { type: "examine", actorId: "p1", targetId: "p2", slotIndex: 1, role: "contessa", forcedSwap: true });
    expect(knownCards(game, "p0")).toEqual([]);
  });
});
