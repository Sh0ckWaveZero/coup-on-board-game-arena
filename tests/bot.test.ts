import { describe, expect, test } from "bun:test";
import {
  answerChallenge,
  chooseExamineCard,
  chooseInfluence,
  chooseStartingFaction,
  completeExchange,
  completeExamine,
  createGame,
  respondBlock,
  respondChallenge,
  respondEmbezzle,
  submitAction,
  type GameState,
} from "../src/shared/engine";
import * as Bot from "../src/shared/bot";
import { setBotBudgetScale } from "../src/shared/bot/decide";
import * as Legacy from "../scripts/sim/legacyBot";

type Kind = "new" | "legacy";

const definitions = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `p${index}`, name: `Player ${index + 1}`, isBot: true }));
const seeded = (seed: number) => {
  let state = seed;
  Math.random = () => (state = (state * 16807) % 2147483647) / 2147483646;
};

/** Plays one decision for whoever has to act; even seats play the new bot, odd seats the old one. */
function step(game: GameState, kinds: (id: string) => Kind): void {
  const id = (game.phase === "action" ? game.players[game.turnIndex].id : game.currentResponderId)!;
  const bot = kinds(id) === "new" ? Bot : Legacy;
  switch (game.phase) {
    case "chooseFaction":
      return chooseStartingFaction(game, id, bot.botChooseStartingFaction(game, id));
    case "action":
      return submitAction(game, id, bot.botChooseAction(game, id));
    case "challenge":
      return respondChallenge(game, id, bot.botShouldChallenge(game, id) ? "challenge" : "pass");
    case "block": {
      const decision = bot.botChooseBlock(game, id);
      return respondBlock(game, id, decision.choice, decision.role ?? null);
    }
    case "prove": {
      const decision = bot.botChooseProof(game, id);
      return answerChallenge(game, id, decision.decision, decision.slotIndex ?? null);
    }
    case "loseInfluence":
      return chooseInfluence(game, id, bot.botChooseLoss(game, id));
    case "exchange":
      return completeExchange(game, id, bot.botChooseExchange(game, id));
    case "examineSelect":
      return chooseExamineCard(game, id, bot.botChooseExamineCard(game, id));
    case "examine":
      return completeExamine(game, id, bot.botChooseExamine(game, id));
    case "embezzleResponse":
      return respondEmbezzle(game, id, bot.botChooseEmbezzleResponse(game, id));
    default:
      throw new Error(`Nothing to do in phase ${game.phase}`);
  }
}

function play(count: number, reformation: boolean, difficulty: "normal" | "hard", kinds: (id: string) => Kind = () => "new"): GameState {
  const defs = definitions(count);
  const game = createGame(defs, defs[count - 1].id, Math.random, { reformation, botDifficulty: difficulty });
  let steps = 0;
  while (game.phase !== "finished" && steps < 8000) {
    steps += 1;
    step(game, kinds);
  }
  return game;
}

describe("belief-driven bots", () => {
  const originalRandom = Math.random;

  test("finish small and full tables in both modes with legal moves only", () => {
    setBotBudgetScale(0.1);
    seeded(31415);
    try {
      for (const reformation of [false, true]) {
        for (const count of [3, 7, 10]) {
          const game = play(count, reformation, "hard");
          expect(game.phase).toBe("finished");
          expect(game.winnerId).not.toBeNull();
          expect(game.players.filter((player) => player.influence.some((card) => !card.faceUp))).toHaveLength(1);
        }
      }
    } finally {
      setBotBudgetScale(1);
      Math.random = originalRandom;
    }
  });

  test("the same table and the same dice give the same game", () => {
    setBotBudgetScale(0.1);
    seeded(2718);
    const first = play(5, true, "hard");
    seeded(2718);
    const second = play(5, true, "hard");
    setBotBudgetScale(1);
    Math.random = originalRandom;
    expect({ winner: second.winnerId, turns: second.turnNumber, log: second.log }).toEqual({ winner: first.winnerId, turns: first.turnNumber, log: first.log });
  });

  test("the hard bot beats the previous hard bot when it holds two of three seats", () => {
    setBotBudgetScale(1);
    seeded(1618);
    let wins = 0;
    // 24 games, not 12: over 10 seeds the new bot wins about 91% of these, and one seed of 12 games swung from 9 to 12.
    const games = 24;
    try {
      for (let index = 0; index < games; index += 1) {
        const game = play(3, false, "hard", (id) => (Number(id.slice(1)) % 2 === 0 ? "new" : "legacy"));
        if (game.winnerId && Number(game.winnerId.slice(1)) % 2 === 0) wins += 1;
      }
    } finally {
      setBotBudgetScale(1);
      Math.random = originalRandom;
    }
    // Two of three seats would be a fair 16 of 24; anything near that means the bot stopped reading the table.
    expect(wins).toBeGreaterThanOrEqual(20);
  });

  test("never declares a steal against a rival with no coins", () => {
    setBotBudgetScale(0.1);
    try {
      for (let seed = 1; seed <= 40; seed += 1) {
        seeded(seed);
        const game = createGame(definitions(3), "p0", Math.random, { reformation: false, botDifficulty: "hard" });
        game.players[0].influence = [{ role: "captain", faceUp: false }, { role: "captain", faceUp: false }];
        game.players[1].coins = 0;
        game.players[2].coins = seed % 2 === 0 ? 0 : 2;
        const action = Bot.botChooseAction(game, "p0");
        if (action.id === "steal") expect(game.players.find((player) => player.id === action.targetId)!.coins).toBeGreaterThan(0);
        expect(() => submitAction(game, "p0", action)).not.toThrow();
      }
    } finally {
      setBotBudgetScale(1);
      Math.random = originalRandom;
    }
  });
});
