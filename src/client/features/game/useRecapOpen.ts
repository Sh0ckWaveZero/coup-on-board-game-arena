import { useState } from "react";

const RECAP_OPEN_KEY = "court-recap-open";

/** Whether the match recap is expanded. Remembered between games. */
export function useRecapOpen() {
  const [recapOpen, setRecapOpen] = useState(() => localStorage.getItem(RECAP_OPEN_KEY) !== "false");
  const toggleRecap = () => {
    setRecapOpen(!recapOpen);
    localStorage.setItem(RECAP_OPEN_KEY, String(!recapOpen));
  };
  return { recapOpen, toggleRecap };
}
