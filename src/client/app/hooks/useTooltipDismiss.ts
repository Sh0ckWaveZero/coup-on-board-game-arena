import { useEffect } from "react";

const TRIGGERS = "[data-tooltip], .seat-history-trigger, .claim-status-lockup";
const RESTORE_ON = ["pointerenter", "pointerleave", "blur"];

/** Escape hides a CSS tooltip without moving the pointer or focus; it returns on the next hover or focus. */
export function useTooltipDismiss() {
  useEffect(() => {
    const dismissed = new Set<Element>();
    const restore = ({ target, type }: Event) => {
      if (!(target instanceof HTMLElement)) return;
      // A badge's focus sits on the button inside the trigger; leaving that button with the pointer is not leaving the trigger.
      const trigger = type === "blur" ? target.closest<HTMLElement>(TRIGGERS) : target;
      if (trigger && dismissed.delete(trigger)) delete trigger.dataset.tooltipDismissed;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      for (const trigger of document.querySelectorAll<HTMLElement>(TRIGGERS)) {
        // The crest tooltip is a sibling, so hovering it does not count as hovering its trigger.
        const shown = trigger.matches(":hover, :focus-visible, .claim-status-lockup:is(:focus-within, .is-open)")
          || trigger.nextElementSibling?.matches(".crest-stats:hover");
        if (!shown || dismissed.has(trigger)) continue;
        trigger.dataset.tooltipDismissed = "";
        dismissed.add(trigger);
        // The dialog around it stays open; the next Escape closes that.
        if (trigger.closest("dialog")) event.preventDefault();
      }
    };
    const listeners = new AbortController();
    const { signal } = listeners;
    window.addEventListener("keydown", onKeyDown, { signal });
    // None of these bubble, so they are caught on the way down.
    for (const type of RESTORE_ON) document.addEventListener(type, restore, { capture: true, signal });
    return () => listeners.abort();
  }, []);
}
