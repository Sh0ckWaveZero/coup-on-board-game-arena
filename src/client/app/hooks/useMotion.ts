import { useCallback, useEffect, useState } from "react";
import { useMediaQuery } from "./useMediaQuery";

type MotionChoice = "reduce" | "full";
const MOTION_KEY = "court-reduce-motion";

/** Older versions saved "true" or "false" on every visit, so only "true" shows that the player chose. */
function storedMotionChoice(): MotionChoice | null {
  const stored = localStorage.getItem(MOTION_KEY);
  if (stored === "reduce" || stored === "true") return "reduce";
  return stored === "full" ? "full" : null;
}

export const useSystemReduceMotion = () => useMediaQuery("(prefers-reduced-motion: reduce)");

export function useMotion() {
  const systemReduceMotion = useSystemReduceMotion();
  const [motionChoice, setMotionChoice] = useState<MotionChoice | null>(storedMotionChoice);
  const reduceMotion = motionChoice ? motionChoice === "reduce" : systemReduceMotion;
  // Choosing what the device already asks for is not an override, so later changes on the device still apply.
  const setReduceMotion = useCallback((next: boolean) => {
    setMotionChoice(next === systemReduceMotion ? null : next ? "reduce" : "full");
  }, [systemReduceMotion]);

  useEffect(() => {
    document.body.classList.toggle("reduce-motion", reduceMotion);
  }, [reduceMotion]);

  useEffect(() => {
    if (motionChoice) localStorage.setItem(MOTION_KEY, motionChoice);
    else localStorage.removeItem(MOTION_KEY);
  }, [motionChoice]);

  return { reduceMotion, setReduceMotion };
}
