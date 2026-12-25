import { useMemo, useState } from "react";
import type { ActionId, GameView, RoleId } from "../../../shared/engine";
import type { ScreenMode } from "../model";

export type TableState = ReturnType<typeof useTableState>["table"];
export type TableActions = ReturnType<typeof useTableState>["tableActions"];

/** The game on screen and what the player is doing with it. */
export function useTableState() {
  const [screen, setScreen] = useState<ScreenMode>("setup");
  const [game, setGame] = useState<GameView | null>(null);
  const [selectedAction, setSelectedAction] = useState<ActionId>("income");
  const [selectedTarget, setSelectedTarget] = useState("");
  const [turnModalHidden, setTurnModalHidden] = useState(false);
  const [dealActive, setDealActive] = useState(false);
  const [unopenedSlots, setUnopenedSlots] = useState<number[]>([]);
  const [replacementDraw, setReplacementDraw] = useState<{ id: number; slotIndex: number; role: RoleId } | null>(null);
  const [replacementQueue, setReplacementQueue] = useState<{ slotIndex: number; role: RoleId }[]>([]);

  const tableActions = useMemo(() => {
    const clearReplacements = () => {
      setUnopenedSlots([]);
      setReplacementDraw(null);
      setReplacementQueue([]);
    };
    const clearSelection = () => {
      setSelectedAction("income");
      setSelectedTarget("");
    };
    return {
      setScreen, setGame, setSelectedAction, setSelectedTarget, setTurnModalHidden, setDealActive,
      setUnopenedSlots, setReplacementDraw, setReplacementQueue,
      clearReplacements,
      clearSelection,
    };
  }, []);

  return {
    table: {
      screen, game, selectedAction, selectedTarget, turnModalHidden, dealActive, unopenedSlots, replacementDraw, replacementQueue,
    },
    tableActions,
  };
}
