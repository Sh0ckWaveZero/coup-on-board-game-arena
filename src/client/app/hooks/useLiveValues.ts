import { useLayoutEffect, useRef, type RefObject } from "react";
import type { GameView, Lang } from "../../../shared/engine";

interface Values {
  lang: Lang;
  muted: boolean;
  reduceMotion: boolean;
  dealActive: boolean;
  myId: string;
  isSpectator: boolean;
  game: GameView | null;
}

export type LiveValues = RefObject<Values>;

/** The latest committed values, for callbacks, timers and socket listeners that outlive a render. */
export function useLiveValues(values: Values): LiveValues {
  const live = useRef(values);
  // Layout effects run before passive effects and before control returns to the event loop.
  useLayoutEffect(() => {
    live.current = values;
  });
  return live;
}
