import { useEffect, useState } from "react";
import { Clock } from "lucide-react";

function useDeadlineSeconds(deadline: number | null): number | null {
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

/** Isolated 1Hz turn countdown badge so <App /> does not re-render every second. */
export function TurnTimerBadge({ deadline }: { deadline: number | null }) {
  const secondsLeft = useDeadlineSeconds(deadline);
  if (secondsLeft === null) return null;
  return (
    <span
      className={`turn-timer${secondsLeft <= 4 ? " is-urgent" : secondsLeft <= 7 ? " is-warn" : ""}`}
      aria-live="off"
    >
      {secondsLeft}s
    </span>
  );
}

/** Isolated 1Hz waiting-seat status badge with urgent styling below 5s. */
export function SeatWaitBadge({ deadline, label }: { deadline: number | null; label: string }) {
  const secondsLeft = useDeadlineSeconds(deadline);
  return (
    <span className={`seat-waiting-pill${secondsLeft !== null && secondsLeft <= 4 ? " is-urgent" : ""}`}>
      <Clock size={12} />
      <span>{label}</span>
      {secondsLeft !== null && <b>{secondsLeft}s</b>}
    </span>
  );
}
