import type { FactionId, GameView } from "../../shared/engine";

type Snapshot = Pick<GameView, "phase" | "turnNumber" | "pending" | "loss">;
type FactionSnapshot = Pick<GameView, "players">;
type ChallengeSnapshot = Pick<GameView, "pending" | "loss" | "currentChallenge">;

/**
 * A block stood when the turn ends with a blocker still recorded and the
 * blocked action never resolved. That happens two ways: nobody challenged
 * the block, or a challenger lost to a proved block and has just given up a
 * card. A failed block clears the blocker and lets the action resolve, so it
 * never matches.
 */
export function blockHeldOnTransition(prev: Snapshot, next: Snapshot): boolean {
  if (!prev.pending?.blockerId || next.turnNumber === prev.turnNumber) return false;
  if (prev.phase === "challenge") return true;
  return prev.phase === "loseInfluence" && prev.loss?.context === "block" && prev.loss.outcome === "challengerLost";
}

/**
 * Players whose faction flipped between snapshots (Convert Self / Convert Rival).
 * Initial faction assignment from `chooseFaction` (where `before.faction` is unset) is ignored.
 */
export function factionShiftsOnTransition(
  prev: FactionSnapshot,
  next: FactionSnapshot,
): { id: string; faction: FactionId }[] {
  const prevById = new Map(prev.players.map((p) => [p.id, p]));
  const shifted: { id: string; faction: FactionId }[] = [];
  for (const player of next.players) {
    const before = prevById.get(player.id);
    if (before?.faction && player.faction && before.faction !== player.faction) {
      shifted.push({ id: player.id, faction: player.faction });
    }
  }
  return shifted;
}

/**
 * Visual subject when a challenge resolves into a loss outcome:
 * - `proven`: the claimant who proved their card (or no-Duke on Embezzle).
 * - `caught`: the claimant exposed as bluffing (or holding Duke / conceding on Embezzle).
 */
export function challengeOutcomeTargetOnTransition(
  prev: ChallengeSnapshot,
  next: ChallengeSnapshot,
): { kind: "proven" | "caught"; playerId: string } | null {
  const outcome = next.loss?.outcome;
  if (!outcome || outcome === prev.loss?.outcome) return null;
  if (outcome === "challengerLost") {
    const proverId =
      prev.currentChallenge?.claimantId ??
      (next.loss?.context === "block" ? next.pending?.blockerId ?? prev.pending?.blockerId : next.loss?.actorId);
    return proverId ? { kind: "proven", playerId: proverId } : null;
  }
  return next.loss?.playerId ? { kind: "caught", playerId: next.loss.playerId } : null;
}

export function scoreMood(game: GameView, myId: string) {
  if (game.phase === "finished") return "calm";
  if (game.phase === "prove" || game.phase === "embezzleResponse") return "challenge";
  const alive = game.players.filter((player) => player.alive);
  if (alive.length === 2) return "duel";
  const self = alive.find((player) => player.id === myId);
  return self?.influence.filter((card) => !card.faceUp).length === 1 ? "danger" : "calm";
}
