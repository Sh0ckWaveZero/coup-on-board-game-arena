import { useCallback, useEffect, useState } from "react";

type MotionChoice = "reduce" | "full";
const MOTION_KEY = "court-reduce-motion";

/** Older versions saved "true" or "false" on every visit, so only "true" shows that the player chose. */
function storedMotionChoice(): MotionChoice | null {
  const stored = localStorage.getItem(MOTION_KEY);
  if (stored === "reduce" || stored === "true") return "reduce";
  return stored === "full" ? "full" : null;
}

export function useSystemReduceMotion() {
  const [reduced, setReduced] = useState(() =>
    typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches),
  );

  useEffect(() => {
    const mediaQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mediaQuery) return;
    const syncPreference = () => setReduced(mediaQuery.matches);
    syncPreference();
    if (mediaQuery.addEventListener) mediaQuery.addEventListener("change", syncPreference);
    else mediaQuery.addListener(syncPreference);
    return () => {
      if (mediaQuery.removeEventListener) mediaQuery.removeEventListener("change", syncPreference);
      else mediaQuery.removeListener(syncPreference);
    };
  }, []);

  return reduced;
}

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
