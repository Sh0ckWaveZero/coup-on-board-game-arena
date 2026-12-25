import { useCallback } from "react";

function clearField(input: HTMLElement | null) {
  input?.removeAttribute("aria-invalid");
  input?.removeAttribute("aria-description");
}

/**
 * `flag` focuses a field that a button needed but found empty, and marks it invalid until the player types.
 * `clear` is for a value filled in by code, which fires no input event.
 */
export function useFieldError() {
  const flag = useCallback((id: string, message: string) => {
    const input = document.getElementById(id);
    if (!input) return;
    input.setAttribute("aria-invalid", "true");
    input.setAttribute("aria-description", message);
    input.addEventListener("input", () => clearField(input), { once: true });
    input.focus();
  }, []);
  const clear = useCallback((id: string) => clearField(document.getElementById(id)), []);
  return { flag, clear };
}
