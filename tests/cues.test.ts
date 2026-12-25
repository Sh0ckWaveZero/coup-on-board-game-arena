import { describe, expect, test } from "bun:test";
import { blockHeldOnTransition, challengeOutcomeTargetOnTransition, factionShiftsOnTransition, scoreMood } from "../src/client/audio/cues";
import {
  answerChallenge,
  chooseInfluence,
  chooseStartingFaction,
  createGame,
  respondBlock,
  respondChallenge,
  submitAction,
  viewGameForPlayer,
  type GameState,
  type GameView,
  type RoleId,
} from "../src/shared/engine";

const definitions = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `p${index}`, name: `Player ${index + 1}`, isBot: false }));
const player = (game: GameState, id: string) => game.players.find((item) => item.id === id)!;
const setHand = (game: GameState, id: string, roles: RoleId[]) => {
  player(game, id).influence = roles.map((role) => ({ role, faceUp: false }));
};
const passCurrent = (game: GameState) => respondChallenge(game, game.currentResponderId!, "pass");

/** Applies each step and records the view a spectating client would diff. */
function transitions(game: GameState, steps: (() => void)[]): [GameView, GameView][] {
  const pairs: [GameView, GameView][] = [];
  let prev = viewGameForPlayer(game, "spectator");
  for (const step of steps) {
    step();
    const next = viewGameForPlayer(game, "spectator");
    pairs.push([prev, next]);
    prev = next;
  }
  return pairs;
}

const heldCount = (pairs: [GameView, GameView][]) => pairs.filter(([prev, next]) => blockHeldOnTransition(prev, next)).length;

function assassinationBlockedByContessa(blockerHand: RoleId[]) {
  const game = createGame(definitions(3), "p0");
  setHand(game, "p0", ["assassin", "duke"]);
  setHand(game, "p1", blockerHand);
  player(game, "p0").coins = 5;
  submitAction(game, "p0", { id: "assassinate", targetId: "p1" });
  passCurrent(game);
  passCurrent(game);
  return game;
}

describe("blockHeldOnTransition", () => {
  test("an unchallenged block holds once", () => {
    const game = assassinationBlockedByContessa(["contessa", "captain"]);
    const pairs = transitions(game, [
      () => respondBlock(game, "p1", "block", "contessa"),
      () => passCurrent(game),
      () => passCurrent(game),
    ]);
    expect(heldCount(pairs)).toBe(1);
    expect(game.players[game.turnIndex].id).toBe("p1");
  });

  test("a challenged block that is proved holds once, after the challenger loses a card", () => {
    const game = assassinationBlockedByContessa(["contessa", "captain"]);
    const pairs = transitions(game, [
      () => respondBlock(game, "p1", "block", "contessa"),
      () => respondChallenge(game, "p2", "challenge"),
      () => answerChallenge(game, "p1", "prove", 0),
      () => chooseInfluence(game, "p2", 0),
    ]);
    expect(heldCount(pairs)).toBe(1);
    const [prev] = pairs.find(([p, n]) => blockHeldOnTransition(p, n))!;
    expect(prev.phase).toBe("loseInfluence");
  });

  test("a bluffed block that is caught never holds", () => {
    const game = assassinationBlockedByContessa(["duke", "ambassador"]);
    const pairs = transitions(game, [
      () => respondBlock(game, "p1", "block", "contessa"),
      () => passCurrent(game),
      () => respondChallenge(game, "p0", "challenge"),
      () => chooseInfluence(game, "p1", 0),
      () => chooseInfluence(game, "p1", 1),
    ]);
    expect(heldCount(pairs)).toBe(0);
    expect(game.players[game.turnIndex].id).toBe("p2");
  });
});

describe("factionShiftsOnTransition", () => {
  test("ignores initial chooseFaction assignment and fires only on actual conversion", () => {
    const game = createGame(definitions(3), "p0", Math.random, { reformation: true });
    const pairs = transitions(game, [
      () => chooseStartingFaction(game, "p0", "loyalist"),
      () => submitAction(game, "p0", { id: "convertSelf" }),
      () => submitAction(game, "p1", { id: "convertOther", targetId: "p2" }),
    ]);

    expect(factionShiftsOnTransition(pairs[0][0], pairs[0][1])).toEqual([]);
    expect(factionShiftsOnTransition(pairs[1][0], pairs[1][1])).toEqual([{ id: "p0", faction: "reformist" }]);
    expect(factionShiftsOnTransition(pairs[2][0], pairs[2][1])).toEqual([{ id: "p2", faction: "reformist" }]);
  });
});

describe("challengeOutcomeTargetOnTransition", () => {
  test("marks the prover when a challenge fails", () => {
    const game = createGame(definitions(3), "p0");
    setHand(game, "p0", ["duke", "captain"]);
    const pairs = transitions(game, [
      () => submitAction(game, "p0", { id: "taxes" }),
      () => respondChallenge(game, "p1", "challenge"),
      () => answerChallenge(game, "p0", "prove", 0),
    ]);

    const outcomes = pairs.map(([prev, next]) => challengeOutcomeTargetOnTransition(prev, next)).filter(Boolean);
    expect(outcomes).toEqual([{ kind: "proven", playerId: "p0" }]);
  });

  test("marks the claimant when a bluff is caught", () => {
    const game = createGame(definitions(3), "p0");
    setHand(game, "p0", ["assassin", "captain"]);
    const pairs = transitions(game, [
      () => submitAction(game, "p0", { id: "taxes" }),
      () => respondChallenge(game, "p1", "challenge"),
    ]);

    const outcomes = pairs.map(([prev, next]) => challengeOutcomeTargetOnTransition(prev, next)).filter(Boolean);
    expect(outcomes).toEqual([{ kind: "caught", playerId: "p0" }]);
  });
});

test("music follows personal danger, duel, challenge and round end in priority order", () => {
  const game = createGame(definitions(3), "p0");
  const view = () => viewGameForPlayer(game, "p0");
  expect(scoreMood(view(), "p0")).toBe("calm");
  player(game, "p0").influence[0].faceUp = true;
  expect(scoreMood(view(), "p0")).toBe("danger");
  expect(scoreMood(view(), "spectator")).toBe("calm");
  for (const card of player(game, "p2").influence) card.faceUp = true;
  expect(scoreMood(view(), "p0")).toBe("duel");
  expect(scoreMood({ ...view(), phase: "prove" }, "p0")).toBe("challenge");
  expect(scoreMood({ ...view(), phase: "embezzleResponse" }, "p0")).toBe("challenge");
  expect(scoreMood({ ...view(), phase: "finished" }, "p0")).toBe("calm");
});
