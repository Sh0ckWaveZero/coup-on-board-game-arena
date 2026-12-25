import { useCallback, useMemo, useRef, useState } from "react";
import { CREST_COUNT, type GameView } from "../../../shared/engine";
import { useAppView } from "../../app/appView";
import { useSeatPicking } from "./useSeatPicking";

/** Seat picking, the open history dialog, and the players queued for the next match with the crests left for them. */
export function useSeatGrid(game: GameView) {
  const { roomId, isWinner, rosterPlayers, setSelectedTarget, setTurnModalHidden } = useAppView();
  const [historyPlayerId, setHistoryPlayerId] = useState<string | null>(null);
  const gamePlayerIds = useMemo(() => new Set(game.players.map((p) => p.id)), [game.players]);
  const queuedPlayers = useMemo(
    () => (isWinner && roomId ? rosterPlayers.filter((p) => !gamePlayerIds.has(p.id)) : []),
    [isWinner, roomId, rosterPlayers, gamePlayerIds],
  );
  const freeCrests = Array.from({ length: CREST_COUNT }, (_, crest) => crest)
    .filter((crest) => !game.players.some((player) => player.crest === crest));
  const gridRef = useRef<HTMLDivElement>(null);
  const pickSeat = useCallback((playerId: string) => {
    setSelectedTarget(playerId);
    setTurnModalHidden(false);
  }, [setSelectedTarget, setTurnModalHidden]);
  useSeatPicking(gridRef, pickSeat);
  return { gridRef, historyPlayerId, setHistoryPlayerId, queuedPlayers, freeCrests };
}
