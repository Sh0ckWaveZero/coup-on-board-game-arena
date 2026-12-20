# AI bots: design

The bots in `src/shared/bot` replaced the threshold bots that used to live in `src/shared/engine.ts`
(`scripts/sim/legacyBot.ts` keeps a copy as the sparring partner). This document explains how they
work and why they are shaped this way. Public function names and signatures are unchanged, so the
server, the client's solo simulation and the tests only import them from `../shared/bot`.

## Measured strength (`bun run sim`, 400 games each, seats and first turn rotated)

| Table | New hard vs previous hard | New hard vs new normal | New normal vs previous normal |
|---|---|---|---|
| 4 players, Classic | 80.5% of games (fair 50%) | 69.5% | 62.7% |
| 5 players, Reformation | 82.0% of games (fair 60%) | 89.7% | not measured |

Decision time of the hard bot on a desktop: about 3 ms on average, 9 ms at the 95th percentile in a
4 player game; 13 ms and 38 ms in a 10 player Reformation game.

## Pieces

| File | Job |
|---|---|
| `src/shared/events.ts` | Typed public history, appended by the engine next to each meaningful log line. |
| `bot/belief.ts` | `Belief`: one weight per player and role (1 = unknown, 0 = certainly not held). Rebuilt from the events; `hasRoleProb` turns weights plus card counting into a probability. |
| `bot/quick.ts` | Fast policy used inside simulations: plausible "average player" decisions with human-like bluff and challenge rates. |
| `bot/rollout.ts` | Determinize (deal the unseen cards to rivals and the deck), then play the game to the end with the real engine and the quick policy. |
| `bot/decide.ts` | Monte Carlo evaluation of the options at a decision point: common random worlds, successive halving, softmax pick. |
| `bot/index.ts` | The ten public `bot*` functions, budgets per difficulty, and a legal fallback for every phase. |

## How a decision is made

1. Build the belief from `game.events`.
2. Sample N consistent worlds (rival hands drawn without replacement from the unseen cards, weighted by the belief; cards the bot saw as Inquisitor are fixed).
3. For every legal option, apply it with the real engine in each world and roll the game forward.
4. Score each option by the share of worlds won; eliminate weak options in rounds so the budget goes to the best few.

The same worlds and random streams are shared by all options, so the comparison is paired and
needs far fewer samples than independent sampling.

## Why these choices

- **Rollouts use the real engine.** Blocks, challenge order, Reformation factions and Embezzle are
  too intertwined to re-implement in a second simulator.
- **The policy inside rollouts only looks at public information plus its own hand.** Otherwise the
  simulation would "know" the sampled cards and overrate challenges and bluffs.
- **Opponents inside rollouts are modelled as average players**, with challenge rates that rise
  with evidence, not as perfect players. The bot then bluffs when a bluff is likely to be believed
  and challenges when a claim is unlikely, which is what makes a bluffing game work.
- **Deterministic budgets** (worlds and step caps, not wall-clock) so tests are reproducible. A
  wall-clock cap exists only as a safety net for the event loop.

## Evidence weights (belief.ts)

| Event | Effect on the claimed role |
|---|---|
| Claim for an action | x4 (x3 for Captain / Inquisitor); a repeat claim while it stands x2 |
| Claim to block | Contessa x2, steal blockers x5, Duke blocking Foreign Aid x9 |
| Proved when challenged | back to neutral: the card went into the deck and was replaced |
| Declined proof | 0 until the hand changes |
| Allowed Foreign Aid / Steal / Assassinate | Duke x0.3 / steal blockers x0.35 / Contessa x0.08 |
| Income or Foreign Aid below 7 coins | mild negative evidence on Duke, Assassin, Captain, Ambassador |
| Exchange of k cards, forced swap, Embezzle show | weights move back toward 1 |

## Budgets

| | worlds | step cap | pick temperature | evidence trust |
|---|---|---|---|---|
| hard | 48 | 260 | 0.02 | 1 |
| normal | 16 | 150 | 0.06 | 0.85 |

Each decision is also cut off after 80 ms on the server (45 ms in the browser) whatever the
budget, so a slow phone or a busy event loop loses quality, not responsiveness. `BOT_WORLDS` and
`BOT_TIME_CAP_MS` override both from the environment.

## Known limits

- **The solo mode runs the bots in the browser**, so their budget is capped tighter there.
- **3 player tables are the most budget sensitive**: with a tenth of the budget the new hard bot
  only breaks even with the old one, at full budget it wins 11 of 12.
- **The opponent model inside simulations is a fixed "average player".** Against a table that
  challenges far more or less than that model, the bot is not re-tuned.
