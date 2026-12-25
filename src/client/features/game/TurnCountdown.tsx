import { Clock } from "lucide-react";
import { useDeadlineSeconds } from "./useDeadlineSeconds";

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
