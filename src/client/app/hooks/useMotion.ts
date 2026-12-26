import { useCallback, useEffect, useState } from "react";
import { useMediaQuery } from "./useMediaQuery";

type MotionChoice = "reduce" | "full" | "balanced";
const MOTION_KEY = "court-reduce-motion";

/** Older versions saved "true" or "false" on every visit, so only "true" shows that the player chose. */
function storedMotionChoice(): MotionChoice | null {
  const stored = localStorage.getItem(MOTION_KEY);
  if (stored === "reduce" || stored === "true") return "reduce";
  return stored === "full" || stored === "balanced" ? stored : null;
}

export const useSystemReduceMotion = () => useMediaQuery("(prefers-reduced-motion: reduce)");

export function useMotion() {
  const systemReduceMotion = useSystemReduceMotion();
  const [motionChoice, setMotionChoice] = useState<MotionChoice | null>(storedMotionChoice);
  const motionLevel = motionChoice ?? (systemReduceMotion ? "reduce" : "full");
  const reduceMotion = motionLevel === "reduce";
  const setMotionLevel = useCallback((level: MotionChoice) => {
    setMotionChoice(level === (systemReduceMotion ? "reduce" : "full") ? null : level);
  }, [systemReduceMotion]);
  useEffect(() => {
    document.body.dataset.motion = motionLevel;
    document.body.classList.toggle("reduce-motion", reduceMotion);
  }, [reduceMotion, motionLevel]);

  useEffect(() => {
    if (motionChoice) localStorage.setItem(MOTION_KEY, motionChoice);
    else localStorage.removeItem(MOTION_KEY);
  }, [motionChoice]);

  return { motionLevel, setMotionLevel, reduceMotion };
}
