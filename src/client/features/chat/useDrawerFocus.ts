import { useLayoutEffect, useRef, type RefObject } from "react";

/**
 * Moves focus into the drawer when it opens and back to the top bar button when it closes.
 * Returns the ref for the control to focus: not the input, which would raise the phone keyboard.
 */
export function useDrawerFocus(open: boolean, drawerRef: RefObject<HTMLElement | null>) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);
  useLayoutEffect(() => {
    const wasOpen = wasOpenRef.current;
    wasOpenRef.current = open;
    if (open) {
      closeRef.current?.focus({ preventScroll: true });
      return;
    }
    const active = document.activeElement;
    // Focus the player has since moved elsewhere stays where it is.
    if (!wasOpen || (active !== document.body && !drawerRef.current?.contains(active))) return;
    document.querySelector<HTMLElement>(".chat-topbar-btn")?.focus({ preventScroll: true });
  }, [open, drawerRef]);
  return closeRef;
}
