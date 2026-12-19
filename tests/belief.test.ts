import { describe, expect, test } from "bun:test";
import {
  answerChallenge,
  chooseInfluence,
  createGame,
  respondChallenge,
  submitAction,
  type GameState,
  type RoleId,
} from "../src/shared/engine";
import { buildBelief, hasRoleProb, knownCards, ROLE_INDEX, unseenCounts } from "../src/shared/bot/belief";
import { pushEvent } from "../src/shared/events";

const definitions = Array.from({ length: 4 }, (_, index) => ({ id: `p${index}`, name: `Player ${index + 1}`, isBot: true }));
const player = (game: GameState, id: string) => game.players.find((item) => item.id === id)!;
const setHand = (game: GameState, id: string, roles: RoleId[]) => {
  player(game, id).influence = roles.map((role) => ({ role, faceUp: false }));
};
const fresh = () => createGame(definitions, "p0", () => 0.5);
const weight = (game: GameState, id: string, role: RoleId) => buildBelief(game).weights[buildBelief(game).row(id) * 6 + ROLE_INDEX[role]];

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

  test("a card seen with Examine stays known until that slot is replaced", () => {
    const game = fresh();
    pushEvent(game, { type: "examine", actorId: "p0", targetId: "p2", slotIndex: 1, role: "assassin", forcedSwap: false });
    pushEvent(game, { type: "examine", actorId: "p1", targetId: "p3", slotIndex: 0, role: "duke", forcedSwap: true });
    expect(knownCards(game, "p0")).toEqual([{ targetId: "p2", slotIndex: 1, role: "assassin" }]);
    pushEvent(game, { type: "examine", actorId: "p1", targetId: "p2", slotIndex: 1, role: "contessa", forcedSwap: true });
    expect(knownCards(game, "p0")).toEqual([]);
  });
});
