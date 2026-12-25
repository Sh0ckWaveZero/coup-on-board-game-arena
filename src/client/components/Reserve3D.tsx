import { useEffect, useRef } from "react";

export function Reserve3D({
  coins = null,
  reduceMotion = false,
  active = true,
  className = "",
}: {
  coins?: number | null;
  reduceMotion?: boolean;
  active?: boolean;
  className?: string;
}) {
  const hostRef = useRef<HTMLSpanElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const prevCoinsRef = useRef<number | null>(coins);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas || !active) return;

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
  }, [coins, reduceMotion, active]);

  return (
    <span ref={hostRef} className={`reserve-3d-host${className ? ` ${className}` : ""}`} aria-hidden="true">
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />
    </span>
  );
}
