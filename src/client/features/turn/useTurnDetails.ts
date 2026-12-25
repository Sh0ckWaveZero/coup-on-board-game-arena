import { useMemo, useState } from "react";

/** Whether full explanations are shown, remembered on this device. */
export function useTurnDetails() {
  const [detailsOpen, setDetailsOpen] = useState(() => localStorage.getItem("court-details") === "true");
  return useMemo(() => ({
    open: detailsOpen,
    toggle: () => {
      localStorage.setItem("court-details", String(!detailsOpen));
      setDetailsOpen(!detailsOpen);
    },
  }), [detailsOpen]);
}
