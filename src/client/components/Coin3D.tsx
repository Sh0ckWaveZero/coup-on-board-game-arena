import { useEffect, useRef } from "react";

export function Coin3D({ size = 22, reduceMotion = false }: { size?: number; reduceMotion?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const coarse = Boolean(window.matchMedia?.("(pointer: coarse)").matches);
    const dpr = Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);

    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    void import("./coinEngine3d").then(({ subscribeCoin }) => {
      if (cancelled) return;
      unsubscribe = subscribeCoin({ canvas, reduceMotion });
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [size, reduceMotion]);

  return (
    <span className="coin-3d-host" style={{ width: size, height: size }} aria-hidden="true">
      <canvas ref={canvasRef} style={{ width: size, height: size, display: "block" }} />
    </span>
  );
}
