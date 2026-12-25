import { useEffect, useRef, useState } from "react";

/** Draws the treasury coins on `canvasRef`, sized to `hostRef`, and pulses when the amount changes. */
export function useReserveCanvas({ coins, reduceMotion, active }: { coins: number | null; reduceMotion: boolean; active: boolean }) {
  const hostRef = useRef<HTMLSpanElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const prevCoinsRef = useRef<number | null>(coins);

  const [inView, setInView] = useState(false);
  // Kept apart from the drawing below, which starts over whenever the amount changes.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const observer = new IntersectionObserver((entries) => setInView(entries.at(-1)?.isIntersecting ?? false), { rootMargin: "200px" });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas || !active || !inView) return;

    const coarse = Boolean(window.matchMedia?.("(pointer: coarse)").matches);
    const dpr = Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2);

    let repaint: (() => void) | undefined;
    const resize = () => {
      const rect = host.getBoundingClientRect();
      const side = Math.max(24, Math.round(Math.min(rect.width || 32, rect.height || rect.width || 32)));
      const target = Math.min(192, Math.round(side * dpr));
      if (canvas.width !== target || canvas.height !== target) {
        canvas.width = target;
        canvas.height = target;
        repaint?.();
      }
    };
    resize();

    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(resize);
      observer.observe(host);
    }

    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    void import("../three/reserveEngine3d")
      .then(({ subscribeReserve, pulseReserve, repaintReserve }) => {
        if (cancelled) return;
        repaint = repaintReserve;
        unsubscribe = subscribeReserve({ canvas, coins, reduceMotion });
        if (prevCoinsRef.current !== null && coins !== null && prevCoinsRef.current !== coins) {
          pulseReserve();
        }
        prevCoinsRef.current = coins;
      })
      .catch(() => {
        if (cancelled) return;
        repaint = undefined;
        unsubscribe = undefined;
      });

    return () => {
      cancelled = true;
      observer?.disconnect();
      unsubscribe?.();
    };
  }, [coins, reduceMotion, active, inView]);

  return { hostRef, canvasRef };
}
