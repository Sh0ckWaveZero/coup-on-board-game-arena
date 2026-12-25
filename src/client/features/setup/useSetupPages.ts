import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { playCue } from "../../audio/audio";

/** Moves between the main menu and the setup form, through the fire transition when motion is allowed. */
export function useSetupPages(visible: boolean, reduceMotion: boolean, muted: boolean) {
  const [page, setPage] = useState<"menu" | "leaving" | "leaving-3d" | "setup">(() =>
    new URL(location.href).searchParams.has("room") ? "setup" : "menu",
  );
  const focusNext = useRef(false);
  const fireFnRef = useRef<typeof import("../../three/fireTransition3d").runFireTransition | null>(null);
  const cancelFireRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!visible || page !== "menu" || reduceMotion) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let cancelled = false;
    let idleTimer: number | null = null;
    void import("../../three/fireTransition3d")
      .then((mod) => {
        if (cancelled) return;
        fireFnRef.current = mod.runFireTransition;
        // Pre-bake seamless FBM noise texture & compile shaders during idle so click has ZERO hitch.
        idleTimer = window.setTimeout(() => {
          if (!cancelled) mod.warmFireTransition();
        }, 120);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (idleTimer !== null) window.clearTimeout(idleTimer);
    };
  }, [visible, page, reduceMotion]);

  useEffect(() => () => {
    cancelFireRef.current?.();
    cancelFireRef.current = null;
  }, []);

  useEffect(() => {
    if (page !== "leaving") return;
    const timer = window.setTimeout(() => setPage("setup"), 680);
    return () => window.clearTimeout(timer);
  }, [page]);
  useLayoutEffect(() => {
    if (!focusNext.current || page === "leaving" || page === "leaving-3d") return;
    focusNext.current = false;
    document.getElementById("main-content")?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [page]);

  const start = (origin?: { x: number; y: number }) => {
    focusNext.current = true;
    if (reduceMotion || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPage("setup");
      return;
    }
    playCue("fireTransition", muted);
    const runFire = fireFnRef.current;
    if (runFire) {
      setPage("leaving-3d");
      cancelFireRef.current = runFire({
        originX: origin?.x,
        originY: origin?.y,
        onMidpoint: () => setPage("setup"),
        onDone: () => {
          cancelFireRef.current = null;
        },
      });
      return;
    }
    setPage("leaving");
  };
  const backToMenu = () => {
    focusNext.current = true;
    setPage("menu");
  };

  return { page, start, backToMenu };
}
