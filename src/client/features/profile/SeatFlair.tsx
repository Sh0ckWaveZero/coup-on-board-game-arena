import type { Flair } from "../../../shared/rewards";

/** Goes inside the seat's emblem. With an avatar there, the house crest shrinks to a badge. */
export function SeatPortrait({ flair }: { flair: Flair | undefined }) {
  if (!flair) return null;
  return (
    <>
      {flair.image && <img className="seat-avatar" src={flair.image} width="40" height="40" alt="" referrerPolicy="no-referrer" />}
      <span className="seat-level" aria-hidden="true">{flair.level}</span>
    </>
  );
}

/** The emblem's button has its own label, so screen readers get the level beside the name. */
export function SeatLevelText({ flair }: { flair: Flair | undefined }) {
  return flair ? <span className="visually-hidden"> Lv {flair.level}</span> : null;
}
