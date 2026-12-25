import { useEffect, useRef } from "react";

/** Lets the cover art and embers drift with the mouse. Off for touch and reduced motion. */
export function useCoverParallax(reduceMotion: boolean) {
  const coverRef = useRef<HTMLElement>(null);
  const coverArtRef = useRef<HTMLImageElement>(null);
  const embersRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = coverRef.current;
    const art = coverArtRef.current;
    const embers = embersRef.current;
    if (!el || reduceMotion) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce), (hover: none)").matches) return;
    let raf = 0;
    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;
    const portraitQuery = window.matchMedia("(max-aspect-ratio: 6/5)");

    const tick = () => {
      currentX += (targetX - currentX) * 0.08;
      currentY += (targetY - currentY) * 0.08;
      if (portraitQuery.matches) {
        if (art) art.style.translate = "";
        if (embers) embers.style.translate = "";
      } else {
        if (art) art.style.translate = `${(-currentX * 9).toFixed(2)}px ${(-currentY * 7).toFixed(2)}px`;
        if (embers) embers.style.translate = `${(-currentX * 16).toFixed(2)}px ${(-currentY * 10).toFixed(2)}px`;
      }
      if (Math.abs(targetX - currentX) > 0.001 || Math.abs(targetY - currentY) > 0.001) {
        raf = requestAnimationFrame(tick);
      } else {
        raf = 0;
      }
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      targetX = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width - 0.5) * 2));
      targetY = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height - 0.5) * 2));
      if (!raf) raf = requestAnimationFrame(tick);
    };

    const onLeave = () => {
      targetX = 0;
      targetY = 0;
      if (!raf) raf = requestAnimationFrame(tick);
    };

    const listeners = new AbortController();
    el.addEventListener("pointermove", onMove, { passive: true, signal: listeners.signal });
    el.addEventListener("pointerleave", onLeave, { signal: listeners.signal });
    return () => {
      listeners.abort();
      if (raf) cancelAnimationFrame(raf);
      if (art) art.style.translate = "";
      if (embers) embers.style.translate = "";
    };
  }, [reduceMotion]);

  return { coverRef, coverArtRef, embersRef };
}
