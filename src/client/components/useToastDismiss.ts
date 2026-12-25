import type { MouseEvent } from "react";
import { useAppView } from "../app/appView";

/** Clears the message and moves focus off its button, which goes away with it. */
export function useToastDismiss() {
  const { setToast } = useAppView();
  return (event: MouseEvent<HTMLButtonElement>) => {
    const dialog = event.currentTarget.closest("dialog");
    const next = dialog?.querySelector<HTMLElement>("button:not(:disabled, .toast-dismiss)") ?? document.getElementById("main-content");
    next?.focus({ preventScroll: true });
    setToast(null);
  };
}
