import { useEffect, useRef, useState, type RefObject } from "react";
import type { GameView } from "../../../shared/engine";
import type { ThreeFxEngine } from "../../three/fx3d";
import { playTransitionCues, replacedCards, spawnTransitionFx, tableTransition } from "../tableTransition";
import type { LiveValues } from "./useLiveValues";
import type { TableActions, TableState } from "./useTableState";

/** The WebGL overlay, loaded once a game screen is entered. */
export function useFxEngine({ screen, dealActive }: TableState, reduceMotion: boolean, live: LiveValues) {
  const fxRef = useRef<ThreeFxEngine | null>(null);

  useEffect(() => {
    if (screen !== "game" || reduceMotion || fxRef.current) return;
    let cancelled = false;
    void import("../../three/fx3d")
      .then(({ ThreeFxEngine }) => {
        if (cancelled || fxRef.current) return;
        const fx = new ThreeFxEngine(document.body, live.current.reduceMotion, live.current.dealActive);
        fxRef.current = fx;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [screen, live, reduceMotion]);

  useEffect(() => {
    fxRef.current?.setPaused(dealActive);
  }, [dealActive]);

  useEffect(() => {
    return () => {
      fxRef.current?.dispose();
      fxRef.current = null;
    };
  }, []);

  useEffect(() => {
    fxRef.current?.setReducedMotion(reduceMotion);
  }, [reduceMotion]);

  return fxRef;
}

/** Plays the sounds and effects of every change on the table, and queues replacement cards for the player to flip. */
export function useTableEffects({ table, tableActions, prevGameRef, fxRef, myId, reduceMotion, live }: {
  table: TableState;
  tableActions: TableActions;
  prevGameRef: RefObject<GameView | null>;
  fxRef: RefObject<ThreeFxEngine | null>;
  myId: string;
  reduceMotion: boolean;
  live: LiveValues;
}) {
  const { game, dealActive, replacementDraw, replacementQueue } = table;
  const [assassinationImpactId, setAssassinationImpactId] = useState(0);
  const replacementDrawSequenceRef = useRef(0);

  const pendingFrames = useRef(new Set<number>());
  const inGame = table.screen === "game";
  useEffect(() => {
    const frames = pendingFrames.current;
    return () => {
      frames.forEach(cancelAnimationFrame);
      frames.clear();
    };
  }, [inGame, myId, reduceMotion, dealActive]);

  useEffect(() => {
    const prev = prevGameRef.current;
    prevGameRef.current = game;
    if (!prev || !game || dealActive) return;

    const change = tableTransition(prev, game, live.current);
    if (change.assassinateLanded) setAssassinationImpactId((id) => id + 1);
    // Sounds are synchronous, so a cancelled frame or reduced motion never drops them.
    playTransitionCues(game, change, live.current.muted);

    if (game.phase === "finished") {
      tableActions.clearReplacements();
    } else {
      const replaced = replacedCards(prev, game, myId);
      if (replaced.length > 0) {
        tableActions.setUnopenedSlots((cur) => [...new Set([...cur, ...replaced.map((card) => card.slotIndex)])]);
        tableActions.setReplacementQueue((cur) => [...cur, ...replaced]);
      }
    }

    const fx = reduceMotion ? null : fxRef.current;
    if (!inGame || game === prev) return;
    const raf = requestAnimationFrame(() => {
      pendingFrames.current.delete(raf);
      spawnTransitionFx(fx, prev, game, myId, change);
    });
    pendingFrames.current.add(raf);
  }, [game, inGame, myId, reduceMotion, dealActive, prevGameRef, fxRef, live, tableActions]);

  useEffect(() => {
    if (dealActive || game?.phase === "finished" || replacementDraw || replacementQueue.length === 0) return;
    const [next, ...remaining] = replacementQueue;
    tableActions.setReplacementQueue(remaining);
    tableActions.setReplacementDraw({ ...next, id: ++replacementDrawSequenceRef.current });
  }, [dealActive, game?.phase, replacementDraw, replacementQueue, tableActions]);

  return { assassinationImpactId, setAssassinationImpactId };
}
