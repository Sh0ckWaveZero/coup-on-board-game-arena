import type { Flair } from "../../../shared/rewards";
import { cardBackUrl, cardSkin } from "../profile/useFlair";
import { cardBackArt } from "../../lib/cardArt";
import type { CSSProperties } from "react";
import { m } from "../../../paraglide/messages";
import { ArrowRight } from "lucide-react";
import type { RoleId } from "../../../shared/engine";
import { ModalDialog } from "../../components/ModalDialog";
import { RolePortrait } from "../turn/verdict";
import { roleColor } from "../../lib/theme";
import { useReplacementRitual, type ReplacementPhase } from "./useReplacementRitual";

const REPLACEMENT_STEP_COPY: Record<ReplacementPhase, () => string> = {
  draw: m["app.replacement_step_draw"],
  drawing: m["app.replacement_step_drawing"],
  flip: m["app.replacement_step_flip"],
  revealing: m["app.replacement_step_revealing"],
  done: m["app.replacement_step_revealed"],
};

/** One card from start to finish: it leaves the deck, then turns over in place. */
export function ReplacementDrawModal({
  draw,
  flair,
  muted,
  reduceMotion,
  onReveal,
  onKeep,
}: {
  draw: { id: number; slotIndex: number; role: RoleId };
  flair: Flair | undefined;
  muted: boolean;
  reduceMotion: boolean;
  onReveal: (slotIndex: number) => void;
  onKeep: () => void;
}) {
  const { phase, onDeck, faceUp, busy, heading, effectiveReduceMotion, drawCard, flipCard } = useReplacementRitual(draw, muted, reduceMotion, onReveal);
  const step = onDeck
    ? { label: m["app.draw_card"](), go: drawCard }
    : phase === "done"
      ? { label: m["app.keep_in_hand"](), go: onKeep }
      : { label: m["app.open_card"](), go: flipCard };

  return (
    <ModalDialog className={`turn-modal draw-ritual-modal is-entering${effectiveReduceMotion ? " reduce-motion" : ""}`} labelledBy="draw-ritual-modal-title" layer="top">
      <div className="draw-ritual-modal__head">
        <span id="draw-ritual-modal-title" className="eyebrow">{m["app.replacement_card_eyebrow"]()}</span>
        <h2 ref={heading} tabIndex={-1} aria-live="polite" aria-atomic="true">{REPLACEMENT_STEP_COPY[phase]()}</h2>
      </div>

      {/* Tapping the card is a shortcut for the button below, so it is hidden from the keyboard and screen readers. */}
      <div className={`ritual-stage is-${phase}`} style={{ "--role-color": roleColor(draw.role) } as CSSProperties}>
        <span className="ritual-deck" aria-hidden="true" />
        <span className="ritual-deck" aria-hidden="true" />
        <div className="ritual-card" data-no-tap {...cardSkin(flair)}>
          <div className={`ritual-card__turn${faceUp ? " is-face-up" : ""}`}>
            <div className="ritual-card__face" aria-hidden="true"><img src={(flair && cardBackUrl(flair.card)) ?? cardBackArt} alt="" draggable={false} /></div>
            {faceUp && <div className="ritual-card__face ritual-card__face--front"><RolePortrait role={draw.role} /></div>}
          </div>
          <button type="button" className="ritual-card__tap" tabIndex={-1} aria-hidden="true"
            // A tap must not move focus onto a button that screen readers cannot see.
            onMouseDown={(event) => event.preventDefault()}
            onClick={phase === "done" ? undefined : step.go} />
        </div>
        {phase === "done" && (
          <div className="deal-aura replacement-draw-aura" aria-hidden="true">
            <i>✦</i><i>✦</i><i>•</i><i>✦</i><i>•</i><i>✦</i>
          </div>
        )}
      </div>

      <button type="button" data-no-tap className="button button--primary" aria-disabled={busy} onClick={step.go}>
        {step.label} <ArrowRight size={16} />
      </button>
    </ModalDialog>
  );
}
