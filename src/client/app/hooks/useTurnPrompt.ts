import { useEffect, useMemo, useRef } from "react";
import { respondChallenge, type GameState, type GameView } from "../../../shared/engine";
import { playCue, type CueKind } from "../../audio/audio";
import { allyThreat } from "../../features/turn/allyThreat";
import { LOCAL_ID } from "../model";
import type { LiveValues } from "./useLiveValues";
import type { SendRoom } from "./useRoomConnection";
import type { TableActions, TableState } from "./useTableState";

const URGENT_PHASES = new Set<GameView["phase"]>([
  "block", "challenge", "prove", "loseInfluence", "examine", "embezzleResponse",
]);

/** Whose turn it is and whether the viewer has to answer. Spectators never do. */
export function turnFlags(game: GameView | null, myId: string, isSpectator: boolean) {
  const isWinner = game?.phase === "finished";
  const playing = Boolean(game) && !isSpectator;
  const myTurn = playing && game?.currentPlayerId === myId;
  const isMyAction = game?.phase === "action" && myTurn;
  const isMyResponse = playing && !isWinner && game?.currentResponderId === myId;
  return { isWinner, myTurn, isMyAction, needsMyInput: isMyAction || isMyResponse };
}

/** Opens the turn dialog, with a sound, whenever a new turn or decision starts. */
export function useTurnPrompt({ game, dealActive }: TableState, needsMyInput: boolean, tableActions: TableActions, live: LiveValues) {
  const lastPromptKeyRef = useRef<string>("");
  const promptKey = useMemo(
    () => (needsMyInput && game ? `${game.turnNumber}:${game.phase}:${game.currentPlayerId}:${game.currentResponderId ?? ""}` : ""),
    [needsMyInput, game],
  );

  useEffect(() => {
    if (dealActive) return;
    if (promptKey && promptKey !== lastPromptKeyRef.current) {
      lastPromptKeyRef.current = promptKey;
      tableActions.setTurnModalHidden(false);
      const isAssassinationLoss = game?.phase === "loseInfluence" && game.loss?.reason === "assassinate";
      if (!isAssassinationLoss) playCue(game && URGENT_PHASES.has(game.phase) ? "alertPrompt" : "turnPrompt", live.current.muted);
    } else if (!promptKey) {
      lastPromptKeyRef.current = "";
      tableActions.setTurnModalHidden(false);
    }
  }, [promptKey, dealActive, game, tableActions, live]);
}

/** Whether auto-pass may answer this for the viewer. Embezzle challenges and attacks on their own faction are always asked. */
export function canAutoPass(game: GameView, viewerId: string): boolean {
  return game.phase === "challenge" && game.currentResponderId === viewerId && game.challengeContext !== "embezzle" && !allyThreat(game, viewerId);
}

/** Passes challenge windows for a player who turned that on. */
export function useAutoPass({ enabled, table, room, sendRoom, runSoloStep }: {
  enabled: boolean;
  table: TableState;
  room: { roomId: string | null; myId: string; isSpectator: boolean };
  sendRoom: SendRoom;
  runSoloStep: (step: (game: GameState) => void, cue?: CueKind | null) => void;
}) {
  const { game, dealActive } = table;
  const { roomId, myId, isSpectator } = room;
  useEffect(() => {
    if (!enabled || isSpectator || dealActive || !game || !canAutoPass(game, myId)) return;
    const timer = window.setTimeout(() => {
      if (roomId) sendRoom("challenge", { decision: "pass" });
      else runSoloStep((g) => respondChallenge(g, LOCAL_ID, "pass"), null);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [enabled, isSpectator, dealActive, game, myId, roomId, sendRoom, runSoloStep]);
}
