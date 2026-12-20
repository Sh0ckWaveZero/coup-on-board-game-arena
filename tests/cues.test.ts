import { describe, expect, test } from "bun:test";
import { blockHeldOnTransition } from "../src/client/cues";
import {
  answerChallenge,
  chooseInfluence,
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
      () => answerChallenge(game, "p1", "decline"),
      () => chooseInfluence(game, "p1", 0),
      () => chooseInfluence(game, "p1", 1),
    ]);
    expect(heldCount(pairs)).toBe(0);
    expect(game.players[game.turnIndex].id).toBe("p2");
  });
});
