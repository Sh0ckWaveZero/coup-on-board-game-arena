import { useEffect, type RefObject } from "react";

/**
 * A click anywhere on a targetable seat picks it. Delegated from the grid, so the keyboard and screen
 * reader reach the same handler through the seat's own button.
 */
export function useSeatPicking(gridRef: RefObject<HTMLElement | null>, pick: (playerId: string) => void) {
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const onClick = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      // The history button and any other control inside a seat keep their own job.
      if (event.target.closest("button:not(.seat-target)")) return;
      const playerId = event.target.closest<HTMLElement>(".seat-card.is-targetable")?.dataset.seatPlayer;
      if (playerId) pick(playerId);
    };
    grid.addEventListener("click", onClick);
    return () => grid.removeEventListener("click", onClick);
  }, [gridRef, pick]);
}
