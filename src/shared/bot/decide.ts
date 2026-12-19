import type { BotDifficulty, GameState } from "../engine";
import { Belief, buildBelief, knownCards } from "./belief";
import { determinize, rollout } from "./rollout";
import type { Rng } from "./quick";

export interface Option<T> {
  value: T;
  /** Applies the option to the simulated game with the real engine. */
  apply: (game: GameState) => void;
}

export interface Budget {
  /** Sampled worlds per decision. */
  worlds: number;
  /** Simulation steps before a world is scored by table strength instead of its result. */
  maxSteps: number;
  /** Softmax temperature of the final pick: near 0 takes the best, higher values explore. */
  temperature: number;
  /** Below 1 the sampled worlds trust the evidence less. */
  sharpness: number;
}

export const BUDGETS: Record<BotDifficulty, Budget> = {
  hard: { worlds: 48, maxSteps: 260, temperature: 0.02, sharpness: 1 },
  normal: { worlds: 16, maxSteps: 150, temperature: 0.06, sharpness: 0.85 },
};

let budgetScale = 1;
/** Shrinks every budget, for fast test runs. */
export function setBotBudgetScale(scale: number): void {
  budgetScale = Math.max(0.05, scale);
}

/** BOT_WORLDS overrides the sampled worlds for both difficulties, to trade strength for CPU. */
const WORLD_OVERRIDE = typeof process === "undefined" || !process.env?.BOT_WORLDS ? 0 : Number(process.env.BOT_WORLDS);
/** Wall-clock safety net for the event loop and the main thread; decisions normally finish far earlier. */
const TIME_CAP_MS = typeof process !== "undefined" && process.env?.BOT_TIME_CAP_MS
  ? Number(process.env.BOT_TIME_CAP_MS)
  : typeof window === "undefined" ? 80 : 45;

/** Small fast seeded generator, so every option sees the same worlds. */
export function seeded(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Monte Carlo choice. Every option is applied to the same sampled worlds and played forward;
 * weak options are dropped in rounds so the budget concentrates on the best few, and the final
 * pick is a softmax so equally good options stay unpredictable. An option the engine rejects
 * scores below zero and is never chosen unless nothing else is legal.
 */
export function chooseOption<T>(game: GameState, viewerId: string, options: Option<T>[], difficulty: BotDifficulty, rng: Rng): T {
  if (options.length <= 1) return options[0].value;
  const budget = BUDGETS[difficulty] ?? BUDGETS.normal;
  const worlds = WORLD_OVERRIDE > 0 ? WORLD_OVERRIDE : Math.max(2, Math.round(budget.worlds * budgetScale));
  const belief = buildBelief(game);
  const known = knownCards(game, viewerId);
  const seeds = Array.from({ length: worlds }, () => Math.floor(rng() * 4294967296));
  const sums = new Float64Array(options.length);
  const plays = new Uint16Array(options.length);
  const mean = (index: number) => (plays[index] ? sums[index] / plays[index] : -1);
  const started = performance.now();

  let alive = options.map((_, index) => index);
  let used = 0;
  const round = (count: number, keep: number) => {
    for (let n = 0; n < count && used < seeds.length; n += 1, used += 1) {
      for (const index of alive) {
        if (performance.now() - started > TIME_CAP_MS) {
          used = seeds.length;
          break;
        }
        const seed = seeds[used];
        const sim = determinize(game, viewerId, belief, known, seeded(seed), budget.sharpness);
        const simBelief = new Belief(game.players.map((player) => player.id));
        simBelief.weights.set(belief.weights);
        const cursor = sim.events?.length ?? 0;
        let value = -1;
        try {
          options[index].apply(sim);
          value = rollout(sim, viewerId, simBelief, seeded(seed ^ 0x9e3779b9), Math.round(budget.maxSteps * Math.max(0.4, budgetScale)), cursor);
        } catch {
          value = -1;
        }
        sums[index] += value;
        plays[index] += 1;
      }
    }
    alive.sort((a, b) => mean(b) - mean(a));
    alive = alive.slice(0, Math.max(1, Math.min(keep, alive.length)));
  };

  round(Math.ceil(worlds * 0.3), Math.max(2, Math.ceil(options.length / 2)));
  round(Math.ceil(worlds * 0.3), 2);
  round(worlds, 2);

  const best = alive[0];
  if (alive.length === 1 || mean(best) < 0) return options[best].value;
  const top = mean(best);
  const weights = alive.map((index) => Math.exp((mean(index) - top) / budget.temperature));
  let roll = rng() * weights.reduce((sum, weight) => sum + weight, 0);
  let chosen = alive[0];
  for (let k = 0; k < weights.length; k += 1) {
    roll -= weights[k];
    if (roll <= 0) {
      chosen = alive[k];
      break;
    }
  }
  return options[chosen].value;
}
