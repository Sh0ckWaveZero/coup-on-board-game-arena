import { useEffect } from "react";
import { ROLES, type GameView } from "../../../shared/engine";
import { m } from "../../../paraglide/messages";
import type { ShowToast } from "./useToast";

/** Tells the examined player which of their cards the Inquisitor is looking at, since chance picked it. */
export function useExaminedAlert(game: GameView | null, myId: string, showToast: ShowToast) {
  const examine = game?.phase === "examine" && game.pending?.examine?.targetId === myId ? game.pending.examine : null;
  const role = examine ? game?.players.find((player) => player.id === myId)?.influence[examine.slotIndex]?.role : null;
  const actorName = examine ? game?.players.find((player) => player.id === game.pending?.actorId)?.name : undefined;
  const turnNumber = game?.turnNumber;
  useEffect(() => {
    if (role) showToast(m["turn.examined_card"]({ name: actorName ?? m["turn.they"](), role: ROLES[role].name }), false);
  }, [role, actorName, turnNumber, showToast]);
}
