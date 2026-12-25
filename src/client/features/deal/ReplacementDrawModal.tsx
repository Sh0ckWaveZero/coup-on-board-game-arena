import { cardBackArt, cardArt } from "../../lib/cardArt";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { m } from "../../../paraglide/messages";
import { ArrowRight } from "lucide-react";
import type { RoleId } from "../../../shared/engine";
import { playCue } from "../../audio/audio";
import { ModalDialog } from "../../components/ModalDialog";
import { RolePortrait } from "../turn/verdict";
import { roleColor } from "../../lib/theme";
import { useSystemReduceMotion } from "../../app/hooks/useMotion";

type ReplacementPhase = "draw" | "drawing" | "flip" | "revealing" | "done";

/** Match the .ritual-card animation and transition in styles.css. */
const REPLACEMENT_DRAW_MS = 520;
const REPLACEMENT_FLIP_MS = 640;

const REPLACEMENT_STEP_COPY: Record<ReplacementPhase, () => string> = {
  draw: m["app.replacement_step_draw"],
  drawing: m["app.replacement_step_drawing"],
  flip: m["app.replacement_step_flip"],
  revealing: m["app.replacement_step_revealing"],
  done: m["app.replacement_step_revealed"],
};

type ReplacementMutableValue<T> = { current: T };

function scheduleReplacementTimer(
  timerIdsRef: ReplacementMutableValue<number[]>,
  mountedRef: ReplacementMutableValue<boolean>,
  callback: () => void,
  delay: number,
) {
  let timerId = 0;
  timerId = window.setTimeout(() => {
    timerIdsRef.current = timerIdsRef.current.filter((id) => id !== timerId);
    if (mountedRef.current) callback();
  }, delay);
  timerIdsRef.current.push(timerId);
}

type ReplacementRitualActionContext = {
  slotIndex: number;
  muted: boolean;
  reduceMotion: boolean;
  setPhase: (phase: ReplacementPhase) => void;
  onReveal: (slotIndex: number) => void;
  actionLockedRef: ReplacementMutableValue<boolean>;
  scheduleTimer: (callback: () => void, delay: number) => void;
};

function startReplacementDraw(context: ReplacementRitualActionContext) {
  if (context.actionLockedRef.current) return;
  context.actionLockedRef.current = true;
  playCue("shuffle", context.muted);
  if (context.reduceMotion) {
    context.setPhase("flip");
    context.actionLockedRef.current = false;
    return;
  }
  context.setPhase("drawing");
  context.scheduleTimer(() => {
    context.setPhase("flip");
    context.actionLockedRef.current = false;
  }, REPLACEMENT_DRAW_MS);
}

function startReplacementFlip(context: ReplacementRitualActionContext) {
  if (context.actionLockedRef.current) return;
  context.actionLockedRef.current = true;
  if (context.reduceMotion) {
    playCue("reveal", context.muted);
    context.onReveal(context.slotIndex);
    context.setPhase("done");
    return;
  }
  context.setPhase("revealing");
  playCue("reveal", context.muted);
  context.scheduleTimer(() => {
    context.onReveal(context.slotIndex);
    context.setPhase("done");
  }, REPLACEMENT_FLIP_MS);
}

function useReplacementRitual(draw: { slotIndex: number; role: RoleId }, muted: boolean, reduceMotion: boolean, onReveal: (slotIndex: number) => void) {
  const [phase, setPhase] = useState<ReplacementPhase>("draw");
  const systemReduceMotion = useSystemReduceMotion();
  const timerIdsRef = useRef<number[]>([]);
  const actionLockedRef = useRef(false);
  const mountedRef = useRef(false);
  const effectiveReduceMotion = reduceMotion || systemReduceMotion;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      for (const timerId of timerIdsRef.current) window.clearTimeout(timerId);
      timerIdsRef.current = [];
      actionLockedRef.current = false;
    };
  }, []);

  // The face is first drawn mid-turn, so its artwork must already be loaded.
  useEffect(() => { new Image().src = cardArt(draw.role); }, [draw.role]);

  const scheduleTimer = (callback: () => void, delay: number) => {
    scheduleReplacementTimer(timerIdsRef, mountedRef, callback, delay);
  };
  const context = { slotIndex: draw.slotIndex, muted, reduceMotion: effectiveReduceMotion, setPhase, onReveal, actionLockedRef, scheduleTimer };

  return {
    phase,
    effectiveReduceMotion,
    drawCard: () => startReplacementDraw(context),
    flipCard: () => startReplacementFlip(context),
  };
}

/** One card from start to finish: it leaves the deck, then turns over in place. */
export function ReplacementDrawModal({
  draw,
  muted,
  reduceMotion,
  onReveal,
  onKeep,
}: {
  draw: { id: number; slotIndex: number; role: RoleId };
  muted: boolean;
  reduceMotion: boolean;
  onReveal: (slotIndex: number) => void;
  onKeep: () => void;
}) {
  const { phase, effectiveReduceMotion, drawCard, flipCard } = useReplacementRitual(draw, muted, reduceMotion, onReveal);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  const onDeck = phase === "draw" || phase === "drawing";
  const faceUp = phase === "revealing" || phase === "done";
  const busy = phase === "drawing" || phase === "revealing";
  const step = onDeck
    ? { label: m["app.draw_card"](), go: drawCard }
    : phase === "done"
      ? { label: m["app.keep_in_hand"](), go: onKeep }
      : { label: m["app.open_card"](), go: flipCard };

  return (
    <ModalDialog className={`turn-modal draw-ritual-modal is-entering${effectiveReduceMotion ? " reduce-motion" : ""}`} labelledBy="draw-ritual-modal-title" layer="top">
      <div className="draw-ritual-modal__head">
        <span id="draw-ritual-modal-title" className="eyebrow">{m["app.replacement_card_eyebrow"]()}</span>
        <h3 ref={heading} tabIndex={-1} aria-live="polite" aria-atomic="true">{REPLACEMENT_STEP_COPY[phase]()}</h3>
      </div>

      {/* Tapping the card is a shortcut for the button below, so it is hidden from the keyboard and screen readers. */}
      <div className={`ritual-stage is-${phase}`} style={{ "--role-color": roleColor(draw.role) } as CSSProperties}>
        <span className="ritual-deck" aria-hidden="true" />
        <span className="ritual-deck" aria-hidden="true" />
        <div className="ritual-card" data-no-tap>
          <div className={`ritual-card__turn${faceUp ? " is-face-up" : ""}`}>
            <div className="ritual-card__face" aria-hidden="true"><img src={cardBackArt} alt="" draggable={false} /></div>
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
