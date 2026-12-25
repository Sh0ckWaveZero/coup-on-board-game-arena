import { describe, expect, test } from "bun:test";
import {
  answerChallenge,
  chooseInfluence,
  chooseStartingFaction,
  completeExamine,
  completeExchange,
  createGame,
  historyOf as historyEntriesOf,
  respondBlock,
  respondChallenge,
  respondEmbezzle,
  submitAction,
  viewGameForPlayer,
  type GameState,
  type RoleId,
} from "../src/shared/engine";
import {
  botChooseAction,
  botChooseBlock,
  botChooseEmbezzleResponse,
  botChooseExamine,
  botChooseExchange,
  botChooseLoss,
  botChooseProof,
  botChooseStartingFaction,
  botShouldChallenge,
} from "../src/shared/bot";
import { createEmptyRoleClaims, createEmptyStats, recordFinishedMatch } from "../src/client/lib/stats";
import { computeReconnectDelayMs } from "../src/client/lib/reconnect";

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
  test("every viewer sees the same unique crests, and older saves fall back to seat order", () => {
    const game = createGame(definitions(10), "p0");
    const seen = (viewer: string) => viewGameForPlayer(game, viewer).players.map((item) => item.crest);
    expect([...seen("p0")].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(seen("p5")).toEqual(seen("p0"));
    for (const item of game.players) delete item.crest;
    expect(seen("p0")).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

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

  test("the view names the next living player in seat order and clears it once the game ends", () => {
    const game = createGame(definitions(4), "p3");
    expect(viewGameForPlayer(game, "p0").nextPlayerId).toBe("p0");
    player(game, "p0").influence.forEach((card) => { card.faceUp = true; });
    expect(viewGameForPlayer(game, "p1").nextPlayerId).toBe("p1");
    game.phase = "finished";
    expect(viewGameForPlayer(game, "p1").nextPlayerId).toBeNull();
  });

  test("cannot steal from a rival with no coins", () => {
    const game = createGame(definitions(3), "p0");
    player(game, "p1").coins = 0;
    expect(() => submitAction(game, "p0", { id: "steal", targetId: "p1" })).toThrow("There are no coins to steal from this player.");
    expect(game.phase).toBe("action");
    submitAction(game, "p0", { id: "steal", targetId: "p2" });
    expect(game.phase).toBe("challenge");
  });

  describe("per-player history", () => {
    const historyOf = (game: GameState, viewer: string, id: string) =>
      historyEntriesOf(viewGameForPlayer(game, viewer).history, id).map((entry) => entry.line);

    test("a player's history holds only the lines they act in, with coins after each line", () => {
      const game = createGame(definitions(3), "p0");
      setHand(game, "p0", ["duke", "assassin"]);
      submitAction(game, "p0", { id: "taxes" });
      respondChallenge(game, "p1", "challenge");
      answerChallenge(game, "p0", "prove", 0);
      chooseInfluence(game, "p1", 0);
      const challengeLine = "Player 2 challenges Player 1's Duke claim.";
      const challenger = historyOf(game, "p2", "p1");
      expect(challenger).toHaveLength(2);
      expect(challenger[0]).toBe(challengeLine);
      expect(challenger[1]).toStartWith("Player 2 reveals the ");
      expect(historyOf(game, "p2", "p0")).not.toContain(challengeLine);
      expect(historyOf(game, "p2", "p0")).toContain("Player 1 proves the Duke. Their card returns to the deck and is replaced.");
      expect(historyOf(game, "p2", "p2")).toEqual([]);
      const tax = viewGameForPlayer(game, "p2").history.find((entry) => entry.line === "Player 1 takes 3 coins in Tax.");
      expect(tax?.coins).toEqual({ p0: 5 });
      expect(tax?.turn).toBe(1);
    });

    test("passes and allows stay out of history", () => {
      const game = createGame(definitions(3), "p0");
      submitAction(game, "p0", { id: "foreignAid" });
      respondBlock(game, "p1", "allow");
      respondBlock(game, "p2", "allow");
      expect(game.log.some((line) => line.includes("allows the action"))).toBe(true);
      expect(game.history!.some((entry) => entry.line.includes("allows the action"))).toBe(false);
    });

    test("keeps early turns after the 80-line chronicle has dropped them", () => {
      const game = createGame(definitions(2), "p0");
      for (let turn = 0; turn < 100; turn += 1) {
        const id = game.players[game.turnIndex].id;
        submitAction(game, id, { id: "income" });
        player(game, id).coins = 2;
      }
      expect(game.log).toHaveLength(80);
      expect(game.log).not.toContain("Player 1 starts the first turn.");
      expect(historyOf(game, "p0", "p0")[0]).toBe("Player 1 starts the first turn.");
      expect(historyOf(game, "p0", "p1")).toHaveLength(50);
    });

    test("players with the same name keep separate histories", () => {
      const game = createGame([{ id: "a", name: "Sam" }, { id: "b", name: "Sam" }, { id: "c", name: "Kit" }], "a");
      submitAction(game, "a", { id: "income" });
      expect(historyOf(game, "c", "a")).toEqual(["Sam starts the first turn.", "Sam takes 1 coin as Income."]);
      expect(historyOf(game, "c", "b")).toEqual([]);
    });

    test("a game saved before history existed still produces a view", () => {
      const game = createGame(definitions(3), "p0");
      delete game.history;
      expect(viewGameForPlayer(game, "p0").history).toEqual([]);
      submitAction(game, "p0", { id: "income" });
      expect(historyOf(game, "p1", "p0")).toEqual(["Player 1 takes 1 coin as Income."]);
    });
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

  test("a challenged claim with no matching card fails at once, without a proof step", () => {
    const game = createGame(definitions(3), "p0");
    setHand(game, "p0", ["captain", "ambassador"]);
    submitAction(game, "p0", { id: "taxes" });
    respondChallenge(game, "p1", "challenge");
    expect(game.phase).toBe("loseInfluence");
    expect(game.currentResponderId).toBe("p0");
    expect(game.loss).toMatchObject({ playerId: "p0", outcome: "claimantLost", challengerId: "p1", role: "duke" });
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

  test("scales deck to 20 cards for 7-8 players and 25 cards for 9-10 players", () => {
    for (const count of [7, 8, 9, 10]) {
      const expectedTotal = count <= 8 ? 20 : 25;
      const game = createGame(definitions(count), "p0");
      expect(game.deck).toHaveLength(expectedTotal - count * 2);
    }
  });

  test("Reformation: factions alternate, restrict targeting/Foreign Aid, and lift restrictions when one faction remains", () => {
    const game = createGame(definitions(3), "p0", Math.random, { reformation: true });
    expect(game.phase).toBe("chooseFaction");
    chooseStartingFaction(game, "p0", "loyalist");
    expect(game.phase).toBe("action");
    expect(game.players.map((p) => p.faction)).toEqual(["loyalist", "reformist", "loyalist"]);

    player(game, "p0").coins = 10;
    expect(() => submitAction(game, "p0", { id: "coup", targetId: "p2" })).toThrow("same faction");
    submitAction(game, "p0", { id: "coup", targetId: "p1" });
    chooseInfluence(game, "p1", 0);

    // p1 (Reformist) takes Foreign Aid; p0 (Loyalist) can block, p2 (Loyalist) can block
    submitAction(game, "p1", { id: "foreignAid" });
    expect(game.phase).toBe("block");
    respondBlock(game, "p2", "allow");
    respondBlock(game, "p0", "allow");
    expect(player(game, "p1").coins).toBe(4);

    // p2 converts self for 1 coin -> Reserve gets 1; p2 is now Reformist
    submitAction(game, "p2", { id: "convertSelf" });
    expect(game.treasuryReserve).toBe(1);
    expect(player(game, "p2").faction).toBe("reformist");

    // p0 converts p2 back to Loyalist (2 coins -> Reserve gets 3)
    submitAction(game, "p0", { id: "convertOther", targetId: "p2" });
    expect(game.treasuryReserve).toBe(3);
    expect(player(game, "p2").faction).toBe("loyalist");

    // Eliminate p0 naturally via p1's Coup so only p1 (Reformist) and p2 (Loyalist) remain, then convert p2 to Reformist
    player(game, "p0").influence[1].faceUp = true; // p0 down to 1 card
    player(game, "p1").coins = 7;
    submitAction(game, "p1", { id: "coup", targetId: "p0" });
    chooseInfluence(game, "p0", 0); // p0 eliminated -> turn moves to p2

    // p2 converts self to Reformist -> all survivors are now Reformist -> p1 can Coup p2
    submitAction(game, "p2", { id: "convertSelf" });
    expect(player(game, "p2").faction).toBe("reformist");
    player(game, "p1").coins = 7;
    submitAction(game, "p1", { id: "coup", targetId: "p2" });
    expect(game.phase).toBe("loseInfluence");
  });

  test("Reformation: Embezzle challenge handles both Duke-present failure and no-Duke replacement", () => {
    const g1 = createGame(definitions(3), "p0", Math.random, { reformation: true });
    chooseStartingFaction(g1, "p0", "loyalist");
    g1.treasuryReserve = 4;
    setHand(g1, "p0", ["duke", "captain"]);
    submitAction(g1, "p0", { id: "embezzle" });
    respondChallenge(g1, "p1", "challenge");
    expect(g1.phase).toBe("loseInfluence");
    expect(g1.currentResponderId).toBe("p0");
    chooseInfluence(g1, "p0", 1);
    expect(g1.treasuryReserve).toBe(4);
    expect(player(g1, "p0").coins).toBe(2);

    const g2 = createGame(definitions(3), "p0", Math.random, { reformation: true });
    chooseStartingFaction(g2, "p0", "loyalist");
    g2.treasuryReserve = 5;
    setHand(g2, "p0", ["assassin", "contessa"]);
    submitAction(g2, "p0", { id: "embezzle" });
    respondChallenge(g2, "p1", "challenge");
    expect(g2.phase).toBe("embezzleResponse");
    respondEmbezzle(g2, "p0", "show");
    expect(g2.phase).toBe("loseInfluence");
    expect(g2.currentResponderId).toBe("p1");
    expect(player(g2, "p0").coins).toBe(7);
    expect(g2.treasuryReserve).toBe(0);
    chooseInfluence(g2, "p1", 0);
    expect(g2.phase).toBe("action");
  });

  test("Reformation: chance picks the examined card, and never a revealed one", () => {
    const examinedSlot = (revealed?: number) => {
      const game = createGame(definitions(3), "p0", Math.random, { reformation: true });
      chooseStartingFaction(game, "p0", "loyalist");
      if (revealed !== undefined) player(game, "p1").influence[revealed].faceUp = true;
      submitAction(game, "p0", { id: "examine", targetId: "p1" });
      passCurrent(game);
      passCurrent(game);
      return game.pending!.examine!.slotIndex;
    };
    expect(new Set(Array.from({ length: 60 }, () => examinedSlot()))).toEqual(new Set([0, 1]));
    for (let i = 0; i < 10; i += 1) expect(examinedSlot(0)).toBe(1);
  });

  test("Reformation: Inquisitor examines 1 card, forces swap, and draws 1 card on Exchange", () => {
    const game = createGame(definitions(3), "p0", Math.random, { reformation: true });
    chooseStartingFaction(game, "p0", "loyalist");
    setHand(game, "p0", ["inquisitor", "duke"]);
    setHand(game, "p1", ["assassin", "contessa"]);

    submitAction(game, "p0", { id: "examine", targetId: "p1" });
    passCurrent(game);
    passCurrent(game);
    expect(game.phase).toBe("examine");
    expect(game.currentResponderId).toBe("p0");
    const { slotIndex } = game.pending!.examine!;
    expect(viewGameForPlayer(game, "p0").pending?.examine?.role).toBe(player(game, "p1").influence[slotIndex].role);
    expect(viewGameForPlayer(game, "p2").pending?.examine?.role).toBeNull();
    completeExamine(game, "p0", "forceSwap");
    expect(game.phase).toBe("action");
    expect(game.players[game.turnIndex].id).toBe("p1");

    // Inquisitor exchange draws 1 card
    submitAction(game, "p1", { id: "exchange" });
    passCurrent(game);
    passCurrent(game);
    expect(game.phase).toBe("exchange");
    expect(game.pending?.draw).toHaveLength(1);
    completeExchange(game, "p1", null);
    expect(game.phase).toBe("action");
  });

  test("bots finish Reformation games across 2 through 10 seats without getting stuck", () => {
    const originalRandom = Math.random;
    let seed = 2026;
    Math.random = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    try {
      for (const count of [2, 4, 6, 8, 10]) {
        const defs = definitions(count, true);
        const game = createGame(defs, defs[0].id, Math.random, { reformation: true });
        let steps = 0;
        while (game.phase !== "finished" && steps < 6000) {
          steps += 1;
          if (game.phase === "chooseFaction") {
            const id = game.currentResponderId!;
            chooseStartingFaction(game, id, botChooseStartingFaction(game, id));
          } else if (game.phase === "action") {
            const id = game.players[game.turnIndex].id;
            submitAction(game, id, botChooseAction(game, id));
          } else if (game.phase === "challenge") {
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
          } else if (game.phase === "loseInfluence") {
            chooseInfluence(game, game.currentResponderId!, botChooseLoss(game, game.currentResponderId!));
          } else if (game.phase === "exchange") {
            completeExchange(game, game.currentResponderId!, botChooseExchange(game, game.currentResponderId!));
          } else if (game.phase === "examine") {
            completeExamine(game, game.currentResponderId!, botChooseExamine(game, game.currentResponderId!));
          } else if (game.phase === "embezzleResponse") {
            respondEmbezzle(game, game.currentResponderId!, botChooseEmbezzleResponse(game, game.currentResponderId!));
          }
        }
        expect(game.phase).toBe("finished");
        expect(game.winnerId).not.toBeNull();
      }
    } finally {
      Math.random = originalRandom;
    }
  });

  test("hard AI counts revealed + held cards to guarantee bluff catches, survival Contessa bluffs, and claimHistory", () => {
    const game = createGame(definitions(4, true), "p0", Math.random, { botDifficulty: "hard" });
    setHand(game, "p0", ["captain", "assassin"]);
    setHand(game, "p1", ["duke", "duke"]);
    setHand(game, "p2", ["contessa", "duke"]);
    player(game, "p2").influence[1].faceUp = true; // 3rd Duke is now dead publicly; p1 holds the other 2 Dukes!

    submitAction(game, "p0", { id: "taxes" });
    expect(game.claimHistory.p0).toEqual(["duke"]);
    expect(viewGameForPlayer(game, "p1").claimHistory.p0).toEqual(["duke"]);
    // p1 sees 2 Dukes in hand + 1 dead Duke on table => 0 unknown Dukes exist => must challenge!
    expect(botShouldChallenge(game, "p1")).toBe(true);

    // Survival Contessa bluff when Assassinate targets a 1-card hard bot without Contessa
    const surv = createGame(definitions(3, true), "p0", Math.random, { botDifficulty: "hard" });
    setHand(surv, "p0", ["assassin", "duke"]);
    player(surv, "p0").coins = 3;
    setHand(surv, "p1", ["captain", "ambassador"]);
    surv.players[1].influence[0].faceUp = true; // p1 only has 1 hidden card (Ambassador)
    submitAction(surv, "p0", { id: "assassinate", targetId: "p1" });
    passCurrent(surv);
    passCurrent(surv);
    expect(surv.phase).toBe("block");
    expect(botChooseBlock(surv, "p1")).toEqual({ choice: "block", role: "contessa" });
  });

  test("hard bots finish Classic and Reformation games without stalling", () => {
    const originalRandom = Math.random;
    let seed = 4242;
    Math.random = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    try {
      for (const reformation of [false, true]) {
        const defs = definitions(5, true);
        const game = createGame(defs, defs[0].id, Math.random, { reformation, botDifficulty: "hard" });
        let steps = 0;
        while (game.phase !== "finished" && steps < 4000) {
          steps += 1;
          if (game.phase === "chooseFaction") {
            const id = game.currentResponderId!;
            chooseStartingFaction(game, id, botChooseStartingFaction(game, id));
          } else if (game.phase === "action") {
            const id = game.players[game.turnIndex].id;
            submitAction(game, id, botChooseAction(game, id));
          } else if (game.phase === "challenge") {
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
          } else if (game.phase === "loseInfluence") {
            chooseInfluence(game, game.currentResponderId!, botChooseLoss(game, game.currentResponderId!));
          } else if (game.phase === "exchange") {
            completeExchange(game, game.currentResponderId!, botChooseExchange(game, game.currentResponderId!));
          } else if (game.phase === "examine") {
            completeExamine(game, game.currentResponderId!, botChooseExamine(game, game.currentResponderId!));
          } else if (game.phase === "embezzleResponse") {
            respondEmbezzle(game, game.currentResponderId!, botChooseEmbezzleResponse(game, game.currentResponderId!));
          }
        }
        expect(game.phase).toBe("finished");
        expect(game.winnerId).not.toBeNull();
      }
    } finally {
      Math.random = originalRandom;
    }
  });

  test("restored legacy game without claimHistory initializes it safely on claims", () => {
    const game = createGame(definitions(3), "p0");
    delete (game as unknown as Record<string, unknown>).claimHistory;
    expect(() => submitAction(game, "p0", { id: "taxes" })).not.toThrow();
    expect(game.claimHistory.p0).toEqual(["duke"]);
  });

  test("recordFinishedMatch deduplicates repeated matchId across reloads", () => {
    const base = createEmptyStats();
    const entry = { mode: "classic" as const, channel: "solo" as const, won: true, players: 4, turns: 12, winnerName: "Hero" };
    const delta = { challengesMade: 1, challengesWon: 1, bluffsAttempted: 0, bluffsSurvived: 0, blocksMade: 0, coupsLaunched: 1, roleClaims: createEmptyRoleClaims() };
    const once = recordFinishedMatch(base, entry, delta, "solo:match-1");
    expect(once.gamesPlayed).toBe(1);
    expect(once.wins).toBe(1);
    expect(once.recent.length).toBe(1);

    const reloaded = recordFinishedMatch(once, entry, delta, "solo:match-1");
    expect(reloaded.gamesPlayed).toBe(1);
    expect(reloaded.wins).toBe(1);
    expect(reloaded.recent.length).toBe(1);
  });

  test("computeReconnectDelayMs grows exponentially with jitter and caps at 30s", () => {
    expect(computeReconnectDelayMs(0, () => 0)).toBe(700);
    expect(computeReconnectDelayMs(0, () => 1)).toBe(1300);
    expect(computeReconnectDelayMs(1, () => 0.5)).toBe(2000);
    expect(computeReconnectDelayMs(2, () => 0.5)).toBe(4000);
    expect(computeReconnectDelayMs(8, () => 1)).toBe(30000);
  });
});

test("opening deal gives each seat two hidden cards and conserves the full role deck", () => {
  for (const reformation of [false, true]) {
    for (let count = 2; count <= 10; count++) {
      const game = createGame(definitions(count), "p0", undefined, { reformation });
      const cards = [...game.deck];
      for (const seat of game.players) {
        expect(seat.influence).toHaveLength(2);
        for (const card of seat.influence) {
          expect(card.faceUp).toBe(false);
          cards.push(card.role);
        }
      }
      const copies = count <= 6 ? 3 : count <= 8 ? 4 : 5;
      expect(cards).toHaveLength(5 * copies);
      for (const role of ["duke", "assassin", "captain", "contessa", reformation ? "inquisitor" : "ambassador"]) {
        expect(cards.filter((card) => card === role)).toHaveLength(copies);
      }
    }
  }
});
