import { useEffect, useState } from "react";

/** Whole seconds until `deadline`, or null without one. Stops while the page is hidden. */
export function useDeadlineSeconds(deadline: number | null): number | null {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(() =>
    deadline ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000)) : null,
  );

  useEffect(() => {
    if (!deadline) {
      setSecondsLeft(null);
      return;
    }
    const activeDeadline = deadline;
    let timerId = 0;
    function tick() {
      const msLeft = Math.max(0, activeDeadline - Date.now());
      const rem = Math.ceil(msLeft / 1000);
      setSecondsLeft(rem);
      if (msLeft <= 0 || document.hidden) return;
      const nextTickDelay = msLeft % 1000 || 1000;
      timerId = window.setTimeout(tick, Math.max(50, nextTickDelay));
    }
    function onVisibility() {
      window.clearTimeout(timerId);
      if (!document.hidden) tick();
    }
    tick();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearTimeout(timerId);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [deadline]);

  return secondsLeft;
}
