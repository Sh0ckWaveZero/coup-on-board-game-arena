/**
 * Sparring bench for the bots: `bun run sim [--players=4] [--reformation] [--difficulty=hard] [--games=200]`.
 * Half the seats go to one kind of bot and half to the other, with the seating and the first turn
 * rotated every game, so a fair result is the share of seats a kind occupied.
 */
import * as Engine from "../src/shared/engine";
import * as Next from "../src/shared/bot";
import * as Legacy from "./sim/legacyBot";

type Kind = "a" | "b";
type Difficulty = "normal" | "hard";

const args = Object.fromEntries(process.argv.slice(2).map((arg) => arg.replace(/^--/, "").split("=")));
const DEFAULTS = { players: 4, difficulty: "hard", games: 200, seed: 2026 } as const;
const players = Number(args.players ?? DEFAULTS.players);
const reformation = Boolean(args.reformation);
const difficulty = (args.difficulty ?? DEFAULTS.difficulty) as Difficulty;
const games = Number(args.games ?? DEFAULTS.games);

/** Park-Miller "minimal standard" generator: reproducible dice for every run. */
const PARK_MILLER = { multiplier: 16807, modulus: 2147483647 } as const;
const STEP_LIMIT = 8000;
const SLOW_DECISION_PERCENTILE = 0.95;

let seed = Number(args.seed ?? DEFAULTS.seed);
Math.random = () => (seed = (seed * PARK_MILLER.multiplier) % PARK_MILLER.modulus) / (PARK_MILLER.modulus - 1);

const definitions = Array.from({ length: players }, (_, index) => ({ id: `p${index}`, name: ["Morrow", "Vela", "Rook", "Sable", "Orrin", "Nyx", "Corvin", "Iris", "Vale", "Ash"][index], isBot: true }));

/** One decision for the player to move. A = the new bot, B = whatever it is measured against. */
function step(game: Engine.GameState, bDifficulty: Difficulty, newVsLegacy: boolean): void {
  const id = (game.phase === "action" ? game.players[game.turnIndex].id : game.currentResponderId)!;
  const isNew = Number(id.slice(1)) % 2 === 0;
  game.botDifficulty = isNew ? difficulty : bDifficulty;
  if (isNew || !newVsLegacy) {
    switch (game.phase) {
      case "chooseFaction": return Engine.chooseStartingFaction(game, id, Next.botChooseStartingFaction(game, id));
      case "action": return Engine.submitAction(game, id, Next.botChooseAction(game, id));
      case "challenge": return Engine.respondChallenge(game, id, Next.botShouldChallenge(game, id) ? "challenge" : "pass");
      case "block": { const decision = Next.botChooseBlock(game, id); return Engine.respondBlock(game, id, decision.choice, decision.role ?? null); }
      case "prove": { const decision = Next.botChooseProof(game, id); return Engine.answerChallenge(game, id, decision.decision, decision.slotIndex ?? null); }
      case "loseInfluence": return Engine.chooseInfluence(game, id, Next.botChooseLoss(game, id));
      case "exchange": return Engine.completeExchange(game, id, Next.botChooseExchange(game, id));
      case "examineSelect": return Engine.chooseExamineCard(game, id, Next.botChooseExamineCard(game, id));
      case "examine": return Engine.completeExamine(game, id, Next.botChooseExamine(game, id));
      case "embezzleResponse": return Engine.respondEmbezzle(game, id, Next.botChooseEmbezzleResponse(game, id));
      default: return;
    }
  }
  switch (game.phase) {
    case "chooseFaction": return Engine.chooseStartingFaction(game, id, Legacy.botChooseStartingFaction(game, id));
    case "action": return Engine.submitAction(game, id, Legacy.botChooseAction(game, id));
    case "challenge": return Engine.respondChallenge(game, id, Legacy.botShouldChallenge(game, id) ? "challenge" : "pass");
    case "block": { const decision = Legacy.botChooseBlock(game, id); return Engine.respondBlock(game, id, decision.choice, decision.role ?? null); }
    case "prove": { const decision = Legacy.botChooseProof(game, id); return Engine.answerChallenge(game, id, decision.decision, decision.slotIndex ?? null); }
    case "loseInfluence": return Engine.chooseInfluence(game, id, Legacy.botChooseLoss(game, id));
    case "exchange": return Engine.completeExchange(game, id, Legacy.botChooseExchange(game, id));
    case "examineSelect": return Engine.chooseExamineCard(game, id, Legacy.botChooseExamineCard(game, id));
    case "examine": return Engine.completeExamine(game, id, Legacy.botChooseExamine(game, id));
    case "embezzleResponse": return Engine.respondEmbezzle(game, id, Legacy.botChooseEmbezzleResponse(game, id));
    default: return;
  }
}

function match(label: string, bDifficulty: Difficulty, newVsLegacy: boolean): void {
  const timings: number[] = [];
  let wins = 0;
  let seats = 0;
  let stuck = 0;
  for (let gameIndex = 0; gameIndex < games; gameIndex += 1) {
    // Rotate which seats the new bots hold and who starts, by renaming ids through the seat order.
    const rotated = definitions.map((definition, index) => ({ ...definition, id: `p${(index + gameIndex) % players}` }));
    const game = Engine.createGame(rotated, rotated[gameIndex % players].id, Math.random, { reformation, botDifficulty: difficulty });
    seats += players % 2 === 0 ? players / 2 : Math.ceil(players / 2);
    let steps = 0;
    while (game.phase !== "finished" && steps < STEP_LIMIT) {
      steps += 1;
      const mover = (game.phase === "action" ? game.players[game.turnIndex].id : game.currentResponderId)!;
      const isNew = Number(mover.slice(1)) % 2 === 0;
      const started = performance.now();
      step(game, bDifficulty, newVsLegacy);
      if (isNew) timings.push(performance.now() - started);
    }
    if (game.phase !== "finished") stuck += 1;
    else if (Number(game.winnerId!.slice(1)) % 2 === 0) wins += 1;
  }
  timings.sort((a, b) => a - b);
  const share = wins / games;
  const fair = seats / (games * players);
  const mode = `${players}p ${reformation ? "Reformation" : "classic"}`;
  console.log(`${mode} · ${label} · ${games} games`);
  console.log(`  A wins ${(share * 100).toFixed(1)}% of games against a fair ${(fair * 100).toFixed(1)}% (${wins} wins${stuck ? `, ${stuck} games did not finish` : ""})`);
  console.log(`  A decision time: avg ${(timings.reduce((sum, ms) => sum + ms, 0) / timings.length).toFixed(2)} ms, p95 ${timings[Math.floor(timings.length * SLOW_DECISION_PERCENTILE)].toFixed(1)} ms, worst ${timings[timings.length - 1].toFixed(1)} ms`);
}

console.log(`A = new ${difficulty} bot, B = the previous ${difficulty} bot`);
match(`A vs B`, difficulty, true);
if (difficulty === "hard") {
  console.log("A = new hard bot, B = new normal bot");
  match("A vs B", "normal", false);
}
