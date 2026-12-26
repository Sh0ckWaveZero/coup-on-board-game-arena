import { useCallback, useState, type RefObject } from "react";
import type { GameView } from "../../../shared/engine";
import { LOCAL_ID } from "../model";
import type { LiveValues } from "./useLiveValues";
import type { RoomActions } from "./useRoomState";
import type { TableActions, TableState } from "./useTableState";

/** Leaving a room or a solo game, and starting the next solo round. */
export function useLeaveTable({
  name, table, room, live, prevGameRef, roomActions, tableActions, stopSolo, seatOrder, startSoloGame, leaveRoom,
  disconnectMedia, setToast,
}: {
  name: string;
  table: TableState;
  room: { roomId: string | null; isSpectator: boolean };
  live: LiveValues;
  prevGameRef: RefObject<GameView | null>;
  roomActions: RoomActions;
  tableActions: TableActions;
  stopSolo: () => void;
  seatOrder: () => string[] | undefined;
  startSoloGame: (cleanName: string, seatOrder?: string[]) => void;
  leaveRoom: () => void;
  disconnectMedia: () => void;
  setToast: (toast: null) => void;
}) {
  const { screen, game } = table;
  const { isSpectator } = room;
  const [leavePending, setLeavePending] = useState(false);

  const restartGame = useCallback(() => {
    setLeavePending(false);
    disconnectMedia();
    leaveRoom();
    stopSolo();
    history.replaceState(null, "", location.pathname);
    prevGameRef.current = null;
    live.current.game = null;
    roomActions.clearRoom();
    roomActions.setIsSpectator(false);
    roomActions.setSpectatorCount(0);
    roomActions.setMyId(LOCAL_ID);
    roomActions.setTurnDeadline(null);
    roomActions.setAfkIds([]);
    roomActions.setScores({});
    roomActions.setRoundNumber(1);
    roomActions.setSeatReactions({});
    roomActions.setChatMessages([]);
    roomActions.setMatchHistory([]);
    tableActions.setGame(null);
    tableActions.clearReplacements();
    tableActions.clearSelection();
    tableActions.setDealActive(false);
    tableActions.setScreen("setup");
    setToast(null);
  }, [disconnectMedia, leaveRoom, stopSolo, prevGameRef, live, roomActions, tableActions, setToast]);

  /** Another solo round keeps the same name, seats and table settings instead of going back to setup. */
  const playAgainSolo = useCallback(() => {
    const cleanName = name.trim().slice(0, 22);
    const seats = seatOrder();
    restartGame();
    if (cleanName) startSoloGame(cleanName, seats);
  }, [name, seatOrder, restartGame, startSoloGame]);

  const confirmLeaveAndRestart = useCallback(() => {
    const activeMatch = !isSpectator && screen === "game" && game?.phase !== "finished";
    const inLobby = !isSpectator && screen === "lobby";
    if (activeMatch || inLobby) {
      setLeavePending(true);
      return;
    }
    restartGame();
  }, [screen, game?.phase, restartGame, isSpectator]);

  return { leavePending, setLeavePending, restartGame, playAgainSolo, confirmLeaveAndRestart };
}
