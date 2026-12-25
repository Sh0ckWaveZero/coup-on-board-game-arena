import { useCallback, useLayoutEffect, useRef } from "react";

/** Keeps the bar's `::before` thumb pinned to its pressed button, and glides it there when `selected` changes. */
export function useSlidingThumb(selected: unknown) {
  const barRef = useRef<HTMLDivElement>(null);
  const placedRef = useRef(false);

  // `snap` writes the position with the thumb's transition off, so first paint and resizes never glide in from x = 0.
  const place = useCallback((snap: boolean) => {
    const bar = barRef.current;
    const active = bar?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!bar || !active) return;
    if (snap) bar.setAttribute("data-snap", "");
    bar.style.setProperty("--thumb-x", `${active.offsetLeft}px`);
    bar.style.setProperty("--thumb-w", `${active.offsetWidth}px`);
    if (snap) {
      void bar.offsetWidth;
      bar.removeAttribute("data-snap");
    }
  }, []);

  // Window resizes and web-font swaps change the labels' widths, so re-pin without animating.
  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const observer = new ResizeObserver(() => place(true));
    observer.observe(bar);
    return () => observer.disconnect();
  }, [place]);

  // First layout snaps into place (there is nothing to glide from); every later press glides.
  useLayoutEffect(() => {
    const snap = !placedRef.current;
    placedRef.current = true;
    place(snap);
  }, [place, selected]);

  return barRef;
}
