import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { GameView, RoleId } from "../../../shared/engine";
import type { ShuffleStyle } from "../../../shared/shuffle";
import { playCue, stopShuffleSounds } from "../../audio/audio";
import { applyHoloAtPoint, clearHoloTilt, getStoredGyroEnabled, isGyroGranted, subscribeGyroTilt } from "../../lib/gyro";
import { cardArt } from "../../lib/cardArt";
import { preloadArt } from "../../lib/preloadArt";
import { drawCitadel } from "./citadel";

const PROLOGUE_MS = 4500;
const PROLOGUE_SECONDS = Math.ceil(PROLOGUE_MS / 1000);
const PROLOGUE_SECOND_LINE_MS = 2200;
const PROLOGUE_TICK_MS = 90;

export type DealStage = "prologue" | "shuffle" | "reveal";
export type DealCard = { index: number; role: NonNullable<GameView["players"][number]["influence"][number]["role"]>; faceUp: boolean };

function usePrologueSequence(
  stage: DealStage,
  next: DealStage,
  muted: boolean,
  reduceMotion: boolean,
  canvasRef: RefObject<HTMLCanvasElement | null>,
  setStage: (stage: DealStage) => void,
  setCountdown: (seconds: number) => void,
  setBeat: (beat: number) => void,
) {
  const mutedRef = useRef(muted);
  useLayoutEffect(() => { mutedRef.current = muted; }, [muted]);
  useEffect(() => {
    if (stage !== "prologue") return;
    if (reduceMotion) { setStage("reveal"); return; }
    void import("../../three/deck3d").catch(() => {});
    const started = performance.now();
    playCue("bell", mutedRef.current);
    const stopCanvas = canvasRef.current ? drawCitadel(canvasRef.current, started, PROLOGUE_MS, reduceMotion) : () => {};
    const interval = window.setInterval(() => {
      const elapsed = performance.now() - started;
      setCountdown(Math.max(0, Math.ceil((PROLOGUE_MS - elapsed) / 1000)));
      if (elapsed >= PROLOGUE_SECOND_LINE_MS) setBeat(1);
    }, PROLOGUE_TICK_MS);
    const timer = window.setTimeout(() => setStage(next), PROLOGUE_MS);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timer);
      stopCanvas();
    };
  }, [stage, next, reduceMotion, canvasRef, setStage, setCountdown, setBeat]);
}

function useShuffleSequence(
  stage: DealStage,
  deckStageRef: RefObject<HTMLDivElement | null>,
  playersRef: RefObject<GameView["players"]>,
  playerCount: number,
  viewerId: string,
  style: ShuffleStyle,
  muted: boolean,
  setDealPhase: (phase: number) => void,
  setStage: (stage: DealStage) => void,
) {
  // Read through a ref: changing the sound setting must not start the shuffle over.
  const mutedRef = useRef(muted);
  useLayoutEffect(() => { mutedRef.current = muted; });
  useEffect(() => {
    if (stage !== "shuffle" || !deckStageRef.current) return;
    const host = deckStageRef.current;
    const players = playersRef.current;
    const myIndex = Math.max(0, players.findIndex((player) => player.id === viewerId));
    playCue("deal", mutedRef.current);
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    void import("../../three/deck3d")
      .then(({ startThreeDeckShuffle }) => {
        if (cancelled) return;
        cleanup = startThreeDeckShuffle(host, {
          style,
          players: players.map((player) => ({ id: player.id, name: player.name })),
          myIndex,
          onPhaseChange: setDealPhase,
          onSound: (cue, step) => playCue(cue, mutedRef.current, step),
          onComplete: () => {
            playCue("coin", mutedRef.current);
            setStage("reveal");
          },
        });
      })
      .catch(() => {
        if (!cancelled) setStage("reveal");
      });
    return () => {
      cancelled = true;
      cleanup?.();
      stopShuffleSounds();
    };
  }, [stage, deckStageRef, playersRef, playerCount, viewerId, style, setDealPhase, setStage]);
}

function useRevealGyro(stage: DealStage, reduceMotion: boolean) {
  useEffect(() => {
    if (stage !== "reveal" || reduceMotion || !getStoredGyroEnabled() || !isGyroGranted()) return;
    const selector = ".deal-flip-grid .holo-card";
    const resetCards = () => {
      document.querySelectorAll<HTMLElement>(selector).forEach((element) => clearHoloTilt(element));
    };
    const stop = subscribeGyroTilt(
      (x, y) => document.querySelectorAll<HTMLElement>(selector).forEach((element) => applyHoloAtPoint(element, x, y, true)),
      resetCards,
    );
    return () => {
      stop();
      resetCards();
    };
  }, [stage, reduceMotion]);
}

export function useNextCardFocus(openedCount: number) {
  const stage = useRef<HTMLDivElement>(null);
  // Turning a card removes its button, so the keyboard moves on to the next card, then to Continue.
  useEffect(() => {
    if (openedCount === 0) return;
    const next = stage.current?.querySelector<HTMLElement>(".deck-back-card")
      ?? stage.current?.closest("dialog")?.querySelector<HTMLElement>(".deal-ritual__actions .button");
    next?.focus({ preventScroll: true });
  }, [openedCount]);
  return stage;
}

/** The opening of a match: prologue, shuffle, then the viewer turns over their own cards. */
export function useDealSequence({ game, viewerId, muted, reduceMotion, shuffleOff }: {
  game: GameView;
  viewerId: string;
  muted: boolean;
  reduceMotion: boolean;
  shuffleOff: boolean;
}) {
  const [stage, setStage] = useState<DealStage>(reduceMotion ? "reveal" : "prologue");
  const [countdown, setCountdown] = useState(PROLOGUE_SECONDS);
  const [beat, setBeat] = useState(0);
  const [dealPhase, setDealPhase] = useState(0);
  const [flipped, setFlipped] = useState<Record<number, boolean>>({});
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const deckStageRef = useRef<HTMLDivElement>(null);
  const playersRef = useRef(game.players);
  useLayoutEffect(() => { playersRef.current = game.players; });

  const afterPrologue: DealStage = reduceMotion || shuffleOff ? "reveal" : "shuffle";
  usePrologueSequence(stage, afterPrologue, muted, reduceMotion, canvasRef, setStage, setCountdown, setBeat);
  useShuffleSequence(stage, deckStageRef, playersRef, game.players.length, viewerId, game.shuffleStyle, muted, setDealPhase, setStage);
  useRevealGyro(stage, reduceMotion);

  const viewer = game.players.find((player) => player.id === viewerId);
  const ownCards = (viewer?.influence ?? []).filter((card): card is DealCard => Boolean(card.role));
  // The faces are first drawn when they are turned over, so their artwork must already be loaded.
  const ownRoles = ownCards.map((card) => card.role).join(",");
  useEffect(() => {
    if (ownRoles) for (const role of ownRoles.split(",") as RoleId[]) preloadArt({ src: cardArt(role) });
  }, [ownRoles]);
  const flipCard = (index: number) => setFlipped((previous) => ({ ...previous, [index]: true }));
  const skip = () => setStage(afterPrologue);
  const reveal = () => setStage("reveal");

  return { stage, countdown, beat, dealPhase, flipped, ownCards, canvasRef, deckStageRef, flipCard, skip, reveal };
}
