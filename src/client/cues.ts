import type { GameView } from "../shared/engine";

type Snapshot = Pick<GameView, "phase" | "turnNumber" | "pending" | "loss">;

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
