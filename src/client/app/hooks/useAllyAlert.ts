import { useEffect, useRef } from "react";
import { allyThreat, allyThreatText } from "../../features/turn/allyThreat";
import type { TableState } from "./useTableState";
import type { ShowToast } from "./useToast";

/** Tells the viewer once per attack that a member of their faction is under attack. */
export function useAllyAlert({ game, dealActive }: TableState, viewer: { myId: string; isSpectator: boolean }, autoPass: boolean, showToast: ShowToast) {
  const { myId, isSpectator } = viewer;
  const announcedRef = useRef("");
  useEffect(() => {
    if (!game || dealActive || isSpectator) return;
    const threat = allyThreat(game, myId);
    if (!threat) return;
    const attack = [game.turnNumber, threat.actorId, threat.actionId, threat.targetId].join(":");
    if (announcedRef.current === attack) return;
    announcedRef.current = attack;
    // The challenge dialog already says it, unless auto-pass answers before the dialog can be read.
    const dialogSaysIt = game.phase === "challenge" && game.currentResponderId === myId && !autoPass;
    if (!dialogSaysIt) showToast(allyThreatText(game, threat), false);
  }, [game, dealActive, myId, isSpectator, autoPass, showToast]);
}
