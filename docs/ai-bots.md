# AI bots: design

Status: in progress. `src/shared/events.ts` and `src/shared/bot/belief.ts` exist; the rest of this
document describes what is still to be built and why it is shaped this way.

## Goal

Replace the hand-tuned bots in `src/shared/engine.ts` (`botChooseAction` and friends: fixed
`Math.random() < 0.24` style thresholds) with bots that read the table: they track what every
rival has claimed, what was disproved, and which cards are still unaccounted for, then choose by
simulating the game ahead. Public function names and signatures stay the same, so the server and
the existing tests only change their import line to `../shared/bot`.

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

## Budgets (to be measured with `bun run sim`)

| | worlds | step cap | pick temperature |
|---|---|---|---|
| hard | 16-24 | 260 | 0.02 |
| normal | 6-8 | 150 | 0.12 |

Target: under about 50 ms per decision in a 10 player Reformation game.

## Checks before calling it done

- `bun test`: every game with 2-10 seats, both modes and both difficulties finishes; no bot ever
  returns an illegal move; the same seed gives the same decisions.
- A strength match against the old bots over a few hundred games with rotating seats: the new hard
  bot must clearly beat the old hard bot, and hard must beat normal.
- Decision time percentiles from the same run.
