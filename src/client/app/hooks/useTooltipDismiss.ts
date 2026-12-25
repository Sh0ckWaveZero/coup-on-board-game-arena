import { useEffect } from "react";

const TRIGGERS = "[data-tooltip], .seat-history-trigger";
const RESTORE_ON = ["pointerenter", "pointerleave", "blur"];

/** Escape hides a CSS tooltip without moving the pointer or focus; it returns on the next hover or focus. */
export function useTooltipDismiss() {
  useEffect(() => {
    const dismissed = new Set<EventTarget>();
    const restore = (event: Event) => {
      if (event.target instanceof HTMLElement && dismissed.delete(event.target)) delete event.target.dataset.tooltipDismissed;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      for (const trigger of document.querySelectorAll<HTMLElement>(TRIGGERS)) {
        // The crest tooltip is a sibling, so hovering it does not count as hovering its trigger.
        if (!trigger.matches(":hover, :focus-visible") && !trigger.nextElementSibling?.matches(".crest-stats:hover")) continue;
        trigger.dataset.tooltipDismissed = "";
        dismissed.add(trigger);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    // None of these bubble, so they are caught on the way down.
    for (const type of RESTORE_ON) document.addEventListener(type, restore, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      for (const type of RESTORE_ON) document.removeEventListener(type, restore, true);
    };
  }, []);
}
