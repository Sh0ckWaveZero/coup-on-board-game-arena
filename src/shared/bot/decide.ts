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

const FULL_BUDGET = 1;
const MIN_BUDGET_SCALE = 0.05;
let budgetScale = FULL_BUDGET;
/** Shrinks every budget, for fast test runs. */
export function setBotBudgetScale(scale: number): void {
  budgetScale = Math.max(MIN_BUDGET_SCALE, scale);
}

const NO_OVERRIDE = 0;
/** BOT_WORLDS overrides the sampled worlds for both difficulties, to trade strength for CPU. */
const WORLD_OVERRIDE = typeof process === "undefined" || !process.env?.BOT_WORLDS ? NO_OVERRIDE : Number(process.env.BOT_WORLDS);

/** Wall-clock safety net for the event loop and the main thread; decisions normally finish far earlier. */
const SERVER_TIME_CAP_MS = 80;
const BROWSER_TIME_CAP_MS = 45;
const TIME_CAP_MS = typeof process !== "undefined" && process.env?.BOT_TIME_CAP_MS
  ? Number(process.env.BOT_TIME_CAP_MS)
  : typeof window === "undefined" ? SERVER_TIME_CAP_MS : BROWSER_TIME_CAP_MS;

/** Seeds are drawn from the whole 32-bit range. */
const SEED_SPACE = 2 ** 32;
/** Added to the seed of the dealing stream so the play-out rolls differ from it. */
const STREAM_SALT = 0x9e3779b9;

/** An option the engine rejected scores below any result and is never chosen while another one is legal. */
const REJECTED = -1;

const MIN_WORLDS = 2;
const MIN_STEP_SCALE = 0.4;
/** The two early rounds each use this share of the worlds to thin out the weak options. */
const EARLY_ROUND_SHARE = 0.3;
const FINALISTS = 2;
/** At least this many options survive the first round. */
const FIRST_ROUND_SURVIVORS = 2;

/** Small fast 32-bit seeded generator (mulberry32), so every option sees the same worlds. The numbers are the algorithm's own mixing constants. */
export function seeded(seed: number): Rng {
  const INCREMENT = 0x6d2b79f5;
  const SHIFT_A = 15;
  const SHIFT_B = 7;
  const SHIFT_C = 61;
  const SHIFT_D = 14;
  let state = seed >>> 0;
  return () => {
    state = (state + INCREMENT) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> SHIFT_A), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> SHIFT_B), mixed | SHIFT_C);
    return ((mixed ^ (mixed >>> SHIFT_D)) >>> 0) / SEED_SPACE;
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
  const worlds = WORLD_OVERRIDE > NO_OVERRIDE ? WORLD_OVERRIDE : Math.max(MIN_WORLDS, Math.round(budget.worlds * budgetScale));
  const belief = buildBelief(game);
  const known = knownCards(game, viewerId);
  const seeds = Array.from({ length: worlds }, () => Math.floor(rng() * SEED_SPACE));
  const sums = new Float64Array(options.length);
  const plays = new Uint16Array(options.length);
  const mean = (index: number) => (plays[index] ? sums[index] / plays[index] : REJECTED);
  const started = performance.now();

  let alive = options.map((_, index) => index);
  let used = 0;
  const round = (count: number, keep: number) => {
    const survivors = Math.max(1, Math.min(keep, alive.length));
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
        let value = REJECTED;
        try {
          options[index].apply(sim);
          const steps = Math.round(budget.maxSteps * Math.max(MIN_STEP_SCALE, budgetScale));
          value = rollout(sim, viewerId, simBelief, seeded(seed ^ STREAM_SALT), steps, cursor);
        } catch {
          value = REJECTED;
        }
        sums[index] += value;
        plays[index] += 1;
      }
    }
    alive.sort((a, b) => mean(b) - mean(a));
    alive = alive.slice(0, survivors);
  };

  const earlyWorlds = Math.ceil(worlds * EARLY_ROUND_SHARE);
  const betterHalf = Math.ceil(options.length / 2);
  round(earlyWorlds, Math.max(FIRST_ROUND_SURVIVORS, betterHalf));
  round(earlyWorlds, FINALISTS);
  round(worlds, FINALISTS);

  const best = alive[0];
  if (alive.length === 1 || mean(best) <= REJECTED) return options[best].value;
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
