import { useEffect, useState } from "react";

/** An on/off setting that is off by default and remembered on this device. */
export function useStoredFlag(key: string) {
  const [on, setOn] = useState<boolean>(() => localStorage.getItem(key) === "true");
  useEffect(() => {
    localStorage.setItem(key, String(on));
  }, [key, on]);
  return [on, setOn] as const;
}
