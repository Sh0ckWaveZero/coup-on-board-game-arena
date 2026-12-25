import { useEffect, useRef, useState } from "react";
import type { RoleId } from "../../../shared/engine";
import { useSystemReduceMotion } from "../../app/hooks/useMotion";
import { playCue } from "../../audio/audio";
import { portraitImage } from "../../lib/cardArt";
import { preloadArt } from "../../lib/preloadArt";

export type ReplacementPhase = "draw" | "drawing" | "flip" | "revealing" | "done";

/** Match the .ritual-card animation and transition in styles.css. */
const REPLACEMENT_DRAW_MS = 520;
const REPLACEMENT_FLIP_MS = 640;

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

export function useReplacementRitual(draw: { slotIndex: number; role: RoleId }, muted: boolean, reduceMotion: boolean, onReveal: (slotIndex: number) => void) {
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
  useEffect(() => preloadArt(portraitImage(draw.role)), [draw.role]);

  const scheduleTimer = (callback: () => void, delay: number) => {
    scheduleReplacementTimer(timerIdsRef, mountedRef, callback, delay);
  };
  const context = { slotIndex: draw.slotIndex, muted, reduceMotion: effectiveReduceMotion, setPhase, onReveal, actionLockedRef, scheduleTimer };

  // The dialog opens on its instruction, and every step after that is announced from the same heading.
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  return {
    phase,
    heading,
    onDeck: phase === "draw" || phase === "drawing",
    faceUp: phase === "revealing" || phase === "done",
    busy: phase === "drawing" || phase === "revealing",
    effectiveReduceMotion,
    drawCard: () => startReplacementDraw(context),
    flipCard: () => startReplacementFlip(context),
  };
}
