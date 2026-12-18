import { describe, expect, test } from "bun:test";
import {
  answerChallenge,
  botChooseAction,
  botChooseBlock,
  botChooseExchange,
  botChooseLoss,
  botChooseProof,
  botShouldChallenge,
  chooseInfluence,
  completeExchange,
  createGame,
  respondBlock,
  respondChallenge,
  submitAction,
  viewGameForPlayer,
  type GameState,
  type RoleId,
} from "../src/shared/engine";

const definitions = (count: number, bots = false) =>
  Array.from({ length: count }, (_, index) => ({ id: `p${index}`, name: `Player ${index + 1}`, isBot: bots }));
const player = (game: GameState, id: string) => game.players.find((item) => item.id === id)!;
const setHand = (game: GameState, id: string, roles: RoleId[]) => {
  player(game, id).influence = roles.map((role) => ({ role, faceUp: false }));
};
const setOneHidden = (game: GameState, id: string, role: RoleId, revealed: RoleId = "duke") => {
  player(game, id).influence = [{ role, faceUp: false }, { role: revealed, faceUp: true }];
};
const passCurrent = (game: GameState) => respondChallenge(game, game.currentResponderId!, "pass");

describe("Coup rules and state transitions (TS)", () => {
  test("sets up 3 through 6 seats with a 15-card deck, visible coins, and private hands", () => {
    for (let count = 3; count <= 6; count += 1) {
      const defs = definitions(count);
      const game = createGame(defs, defs[1].id);
      expect(game.players).toHaveLength(count);
      expect(game.deck).toHaveLength(15 - count * 2);
      expect(game.turnIndex).toBe(1);
      expect(game.players.every((item) => item.coins === 2 && item.influence.length === 2)).toBe(true);
      const view = viewGameForPlayer(game, defs[0].id);
      expect(view.players.map((item) => item.coins)).toEqual(Array(count).fill(2));
      expect(view.players[0].influence.every((card) => card.role !== null)).toBe(true);
      expect(view.players.slice(1).every((item) => item.influence.every((card) => card.role === null))).toBe(true);
      expect(Object.hasOwn(view, "deck")).toBe(false);
    }
  });

  test("a valid claim can be proved, replaced from the deck, and proceeds after the challenger chooses a loss", () => {
    const game = createGame(definitions(3), "p0");
    setHand(game, "p0", ["duke", "assassin"]);
    const deckCount = game.deck.length;
    submitAction(game, "p0", { id: "taxes" });
    respondChallenge(game, "p1", "challenge");
    expect(game.phase).toBe("prove");
    answerChallenge(game, "p0", "prove", 0);
    expect(game.deck).toHaveLength(deckCount);
    expect(game.phase).toBe("loseInfluence");
    chooseInfluence(game, "p1", 0);
    expect(player(game, "p0").coins).toBe(5);
    expect(player(game, "p1").influence.some((card) => card.faceUp)).toBe(true);
    expect(game.phase).toBe("action");
    expect(game.players[game.turnIndex].id).toBe("p1");
  });

  test("a claimant may decline proof even while holding the claimed role", () => {
    const game = createGame(definitions(3), "p0");
    setHand(game, "p0", ["duke", "captain"]);
    submitAction(game, "p0", { id: "taxes" });
    respondChallenge(game, "p1", "challenge");
    answerChallenge(game, "p0", "decline");
    chooseInfluence(game, "p0", 1);
    expect(player(game, "p0").coins).toBe(2);
    expect(game.players[game.turnIndex].id).toBe("p1");
    expect(player(game, "p0").influence[1].faceUp).toBe(true);
  });

  test("a false action claim fails after the claimant declines proof", () => {
    const game = createGame(definitions(3), "p0");
    setHand(game, "p0", ["captain", "ambassador"]);
    submitAction(game, "p0", { id: "taxes" });
    respondChallenge(game, "p1", "challenge");
    const decline = botChooseProof(game, "p0");
    expect(decline.decision).toBe("decline");
    answerChallenge(game, "p0", decline.decision);
    chooseInfluence(game, "p0", 0);
    expect(player(game, "p0").coins).toBe(2);
    expect(game.players[game.turnIndex].id).toBe("p1");
  });

  test("the actor can challenge a bluff block; the target loses influence and the original assassination resumes", () => {
    const game = createGame(definitions(3), "p0");
    setHand(game, "p0", ["assassin", "captain"]);
    setHand(game, "p1", ["duke", "ambassador"]);
    player(game, "p0").coins = 5;
    submitAction(game, "p0", { id: "assassinate", targetId: "p1" });
    passCurrent(game);
    passCurrent(game);
    expect(game.phase).toBe("block");
    respondBlock(game, "p1", "block", "contessa");
    passCurrent(game);
    respondChallenge(game, "p0", "challenge");
    answerChallenge(game, "p1", "decline");
    chooseInfluence(game, "p1", 0);
    expect(game.phase).toBe("loseInfluence");
    chooseInfluence(game, "p1", 1);
    expect(player(game, "p1").influence.every((card) => card.faceUp)).toBe(true);
    expect(game.players[game.turnIndex].id).toBe("p2");
    expect(player(game, "p0").coins).toBe(2);
  });

  test("a true Contessa block is proved, replaced, and stops assassination", () => {
    const game = createGame(definitions(3), "p0");
    setHand(game, "p0", ["assassin", "duke"]);
    setHand(game, "p1", ["contessa", "captain"]);
    player(game, "p0").coins = 5;
    submitAction(game, "p0", { id: "assassinate", targetId: "p1" });
    passCurrent(game);
    passCurrent(game);
    respondBlock(game, "p1", "block", "contessa");
    respondChallenge(game, "p2", "challenge");
    answerChallenge(game, "p1", "prove", 0);
    chooseInfluence(game, "p2", 0);
    expect(player(game, "p1").influence.filter((card) => !card.faceUp)).toHaveLength(2);
    expect(player(game, "p0").coins).toBe(2);
    expect(game.players[game.turnIndex].id).toBe("p1");
  });

  test("a target eliminated while challenging cannot stall the pending assassination", () => {
    const game = createGame(definitions(3), "p0");
    setHand(game, "p0", ["assassin", "captain"]);
    setOneHidden(game, "p1", "duke", "contessa");
    player(game, "p0").coins = 5;
    submitAction(game, "p0", { id: "assassinate", targetId: "p1" });
    respondChallenge(game, "p1", "challenge");
    answerChallenge(game, "p0", "prove", 0);
    chooseInfluence(game, "p1", 0);
    expect(game.phase).toBe("action");
    expect(game.pending).toBeNull();
    expect(game.players[game.turnIndex].id).toBe("p2");
    expect(player(game, "p1").influence.every((card) => card.faceUp)).toBe(true);
  });

  test("Coup is mandatory at 10 coins and cannot be challenged or blocked", () => {
    const game = createGame(definitions(3), "p0");
    player(game, "p0").coins = 10;
    expect(() => submitAction(game, "p0", { id: "income" })).toThrow("must coup");
    submitAction(game, "p0", { id: "coup", targetId: "p1" });
    expect(player(game, "p0").coins).toBe(3);
    expect(game.phase).toBe("loseInfluence");
    chooseInfluence(game, "p1", 0);
    expect(game.players[game.turnIndex].id).toBe("p1");
  });

  test("Ambassador can keep the current hand or exchange 1 or 2 hidden cards", () => {
    for (const swap of [null, { drawnIndex: 1, replaceIndex: 0 }] as const) {
      const game = createGame(definitions(3), "p0");
      setHand(game, "p0", ["ambassador", "duke"]);
      const deckCount = game.deck.length;
      submitAction(game, "p0", { id: "exchange" });
      passCurrent(game);
      passCurrent(game);
      const drawn = [...(game.pending?.draw ?? [])];
      expect(drawn).toHaveLength(2);
      completeExchange(game, "p0", swap);
      expect(game.deck).toHaveLength(deckCount);
      expect(player(game, "p0").influence).toHaveLength(2);
      if (swap) expect(player(game, "p0").influence[0].role).toBe(drawn[1]);
      else expect(player(game, "p0").influence.map((card) => card.role)).toEqual(["ambassador", "duke"]);
    }
    // Exchange BOTH hidden cards using keepRoles
    const game2 = createGame(definitions(3), "p0");
    setHand(game2, "p0", ["ambassador", "duke"]);
    const deckCount2 = game2.deck.length;
    submitAction(game2, "p0", { id: "exchange" });
    passCurrent(game2);
    passCurrent(game2);
    const drawn2 = [...(game2.pending?.draw ?? [])];
    completeExchange(game2, "p0", { keepRoles: [drawn2[0], drawn2[1]] });
    expect(game2.deck).toHaveLength(deckCount2);
    expect(player(game2, "p0").influence.map((c) => c.role)).toEqual([drawn2[0], drawn2[1]]);
  });

  test("bots can reach an end state in 2, 3, 4, 5, and 6 seat games without a stuck phase", () => {
    const originalRandom = Math.random;
    let seed = 1777;
    Math.random = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    try {
      for (let count = 2; count <= 6; count += 1) {
        const defs = definitions(count, true);
        const game = createGame(defs, defs[count - 1].id, Math.random);
        let steps = 0;
        while (game.phase !== "finished" && steps < 3000) {
          steps += 1;
          if (game.phase === "action") submitAction(game, game.players[game.turnIndex].id, botChooseAction(game, game.players[game.turnIndex].id));
          else if (game.phase === "challenge") {
            const id = game.currentResponderId!;
            respondChallenge(game, id, botShouldChallenge(game, id) ? "challenge" : "pass");
          } else if (game.phase === "block") {
            const id = game.currentResponderId!;
            const decision = botChooseBlock(game, id);
            respondBlock(game, id, decision.choice, decision.role ?? null);
          } else if (game.phase === "prove") {
            const id = game.currentResponderId!;
            const decision = botChooseProof(game, id);
            answerChallenge(game, id, decision.decision, decision.slotIndex ?? null);
          } else if (game.phase === "loseInfluence") chooseInfluence(game, game.currentResponderId!, botChooseLoss(game, game.currentResponderId!));
          else if (game.phase === "exchange") completeExchange(game, game.currentResponderId!, botChooseExchange(game, game.currentResponderId!));
        }
        expect(game.phase).toBe("finished");
        expect(game.winnerId).not.toBeNull();
        expect(game.players.filter((item) => item.influence.some((card) => !card.faceUp))).toHaveLength(1);
        const loser = game.players.find((item) => item.id !== game.winnerId)!;
        const finishedView = viewGameForPlayer(game, loser.id);
        const winnerView = finishedView.players.find((item) => item.id === game.winnerId)!;
        expect(winnerView.influence.every((card) => card.role !== null)).toBe(true);
      }
    } finally {
      Math.random = originalRandom;
    }
  });

  test("eliminated players cannot see other players face-down cards until a winner is decided", () => {
    const game = createGame(definitions(3), "p0");
    player(game, "p1").influence[0].faceUp = true;
    player(game, "p1").influence[1].faceUp = true;
    expect(game.phase).not.toBe("finished");

    const deadView = viewGameForPlayer(game, "p1");
    for (const rival of deadView.players.filter((p) => p.id !== "p1")) {
      expect(rival.influence.every((card) => card.faceUp || card.role === null)).toBe(true);
    }
  });
});
