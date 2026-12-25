import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, ChevronsRight, Crown } from "lucide-react";
import { ROLES, TEXT, type GameView, type Lang } from "../../../shared/engine";
import type { ShuffleStyle } from "../../../shared/shuffle";
import { playCue, stopShuffleSounds } from "../../audio/audio";
import { applyHoloAtPoint, clearHoloTilt, getStoredGyroEnabled, isGyroGranted, subscribeGyroTilt } from "../../lib/gyro";
import { holoPointerLeave, holoPointerMove, RoleCard } from "../../components/RoleCard";
import { roleColor } from "../../lib/theme";
import { m } from "../../../paraglide/messages";

function drawCitadel(canvas: HTMLCanvasElement, started: number, duration: number, still: boolean) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  let w = 0, h = 0, frame = 0, last = 0;
  let seed = 1402;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const stars = Array.from({ length: 180 }, () => [rnd(), rnd(), rnd()]);
  const layers = Array.from({ length: 4 }, () => document.createElement("canvas"));

  function resize() {
    // A tab opened in the background can report no size at all, and drawing a 0px canvas throws.
    w = canvas.clientWidth || window.innerWidth || 1;
    h = canvas.clientHeight || window.innerHeight || 1;
    const d = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = w * d;
    canvas.height = h * d;
    ctx!.setTransform(d, 0, 0, d, 0, 0);
    seed = 417;
    const tones = ["#2f2c3a", "#1e1e29", "#13141c", "#08090d"];
    layers.forEach((layer, i) => {
      layer.width = w * d;
      layer.height = h * d;
      const p = layer.getContext("2d");
      if (!p) return;
      p.scale(d, d);
      p.fillStyle = tones[i];
      for (let x = -24; x < w + 64; x += 18 + i * 10 + rnd() * 22) {
        const edge = Math.pow(Math.abs(x / w - 0.5) * 2, 1.8);
        const baseY = h * (0.58 + i * 0.1 - edge * 0.22);
        const towerW = 14 + rnd() * (24 + i * 8);
        const towerH = h * (0.08 + i * 0.03 + rnd() * (0.14 + edge * 0.18));
        p.fillRect(x - towerW / 2, baseY - towerH, towerW, h);
        p.beginPath();
        p.moveTo(x - towerW * 0.58, baseY - towerH);
        p.lineTo(x, baseY - towerH - towerW * (0.9 + rnd() * 1.1));
        p.lineTo(x + towerW * 0.58, baseY - towerH);
        p.closePath();
        p.fill();
      }
    });
  }

  function paint(now: number) {
    if (!still && now - started < duration) frame = requestAnimationFrame(paint);
    if (now - last < 24 && last) return;
    last = now;
    const t = still ? 0.72 : Math.min(1, Math.max(0, (now - started) / duration));
    const cx = w * 0.5;
    const cy = h * (0.31 + 0.2 * (1 - t) ** 3);
    const r = Math.min(w * 0.21, h * 0.145);

    const sky = ctx!.createRadialGradient(cx, cy, 0, cx, cy, h * 0.85);
    sky.addColorStop(0, "#d9884a");
    sky.addColorStop(0.26, "#6b383d");
    sky.addColorStop(0.58, "#1b1d2b");
    sky.addColorStop(1, "#07080c");
    ctx!.fillStyle = sky;
    ctx!.fillRect(0, 0, w, h);

    for (const [a, b, s] of stars) {
      ctx!.fillStyle = `rgba(255,235,196,${0.38 + 0.34 * Math.sin(t * 10 + s * 22)})`;
      ctx!.fillRect(a * w, b * h * 0.62, s * 1.5, s * 1.5);
    }

    const disk = ctx!.createLinearGradient(cx, cy - r, cx, cy + r);
    disk.addColorStop(0, "#fff1c6");
    disk.addColorStop(0.48, "#e39c58");
    disk.addColorStop(1, "#b83b32");
    ctx!.beginPath();
    ctx!.arc(cx, cy, r, 0, Math.PI * 2);
    ctx!.fillStyle = disk;
    ctx!.fill();

    layers.forEach((layer, i) => {
      const z = 1 + t * (i + 1) * 0.036;
      ctx!.drawImage(layer, (w * (1 - z)) / 2, (h * (1 - z)) / 2, w * z, h * z);
      if (i === 3) return;
      const top = h * (0.55 + i * 0.085);
      const fog = ctx!.createLinearGradient(0, top - h * 0.1, 0, top + h * 0.1);
      fog.addColorStop(0, "rgba(218,176,120,0)");
      fog.addColorStop(0.55, "rgba(182,138,94,0.16)");
      fog.addColorStop(1, "rgba(15,16,20,0)");
      ctx!.fillStyle = fog;
      ctx!.fillRect(0, top - h * 0.1, w, h * 0.2);
    });

    const shade = ctx!.createLinearGradient(0, h * 0.38, 0, h);
    shade.addColorStop(0, "rgba(7,8,12,0)");
    shade.addColorStop(0.5, "rgba(7,8,12,0.68)");
    shade.addColorStop(1, "#07080c");
    ctx!.fillStyle = shade;
    ctx!.fillRect(0, 0, w, h);

    for (const [a, b, s] of stars.slice(0, 58)) {
      ctx!.fillStyle = `rgba(255,198,108,${0.28 + s * 0.65})`;
      ctx!.beginPath();
      ctx!.arc(a * w + 16 * Math.sin(t * 7 + b * 20), h * (1.1 - b * 0.36 - t * 0.38 * (0.5 + s)), 0.7 + s * 1.6, 0, Math.PI * 2);
      ctx!.fill();
    }
  }

  const init = () => {
    cancelAnimationFrame(frame);
    resize();
    last = 0;
    paint(performance.now());
  };
  init();
  window.addEventListener("resize", init);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("resize", init);
  };
}

const PROLOGUE_MS = 4500;
const PROLOGUE_SECONDS = Math.ceil(PROLOGUE_MS / 1000);
const PROLOGUE_SECOND_LINE_MS = 2200;
const PROLOGUE_TICK_MS = 90;

type DealStage = "prologue" | "shuffle" | "reveal";
type DealCard = { index: number; role: NonNullable<GameView["players"][number]["influence"][number]["role"]>; faceUp: boolean };

function usePrologueSequence(
  stage: DealStage,
  next: DealStage,
  muted: boolean,
  reduceMotion: boolean,
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  setStage: (stage: DealStage) => void,
  setCountdown: (seconds: number) => void,
  setBeat: (beat: number) => void,
) {
  useEffect(() => {
    if (stage !== "prologue") return;
    void import("../../three/deck3d").catch(() => {});
    const started = performance.now();
    playCue("bell", muted);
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
  }, [stage, next, muted, reduceMotion, canvasRef, setStage, setCountdown, setBeat]);
}

function useShuffleSequence(
  stage: DealStage,
  deckStageRef: React.RefObject<HTMLDivElement | null>,
  playersRef: React.RefObject<GameView["players"]>,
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

function prologueStory(beat: number, lang: Lang, playerCount: number) {
  if (beat === 0) {
    return m["deal.prologue_gather"]({ count: playerCount });
  }
  return m["deal.prologue_one_remains"]();
}

function DealPrologue({ lang, countdown, beat, playerCount, canvasRef, onSkip }: {
  lang: Lang;
  countdown: number;
  beat: number;
  playerCount: number;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  onSkip: () => void;
}) {
  const th = lang === "th";
  return (
    <div className="deal-overlay">
      <section className="prologue" aria-label={th ? TEXT.th.crown : TEXT.en.crown}>
        <canvas ref={canvasRef} aria-hidden="true" />
        <div className="prologue__story">
          <div className="prologue__chapter">✦ &nbsp; COUP · COURT OF ASHES &nbsp; ✦</div>
          <h2>{m["deal.prologue_title"]()}</h2>
          <div className="prologue__prophecy is-whisper" key={beat}>{prologueStory(beat, lang, playerCount)}</div>
        </div>
        <div className="prologue__time">{m["deal.prologue_countdown"]({ seconds: countdown })}</div>
        <button type="button" className="prologue__skip" onClick={onSkip}>
          {m["deal.skip_intro"]()} <ChevronsRight size={16} />
        </button>
        <div className="prologue__progress" />
      </section>
    </div>
  );
}

function FlipCard({ card, index, flipped, lang, muted, reduceMotion, onFlip }: {
  card: DealCard;
  index: number;
  flipped: boolean;
  lang: Lang;
  muted: boolean;
  reduceMotion: boolean;
  onFlip: (index: number) => void;
}) {
  const role = ROLES[card.role];
  const buttonId = useId();
  return (
    <div className="deal-flip-slot" key={card.index}>
      {!flipped ? (<>
        <button
          type="button"
          id={buttonId}
          className="deck-back-card holo-card"
          data-no-tap
          onPointerDown={(event) => holoPointerMove(event, reduceMotion)}
          onPointerMove={(event) => holoPointerMove(event, reduceMotion)}
          onPointerUp={holoPointerLeave}
          onPointerCancel={holoPointerLeave}
          onPointerLeave={holoPointerLeave}
          onClick={() => {
            playCue("reveal", muted);
            onFlip(index);
          }}
        >
          <span className="holo-sheen" aria-hidden="true" />
          <span className="holo-glare" aria-hidden="true" />
          <span className="deck-back-card__crest"><Crown size={24} /></span>
        </button>
        <label className="deal-flip-caption deal-flip-caption--hint" htmlFor={buttonId}>{m["deal.tap_to_flip"]()}</label>
      </>) : (
        <div className="deal-flip-face">
          <RoleCard role={card.role} lang={lang} artworkOnly reduceMotion={reduceMotion} />
          <div className="deal-flip-caption">
            <strong>{role.name}</strong>
            <span>{lang === "th" ? role.abilityTh : role.ability}</span>
          </div>
          <div className="deal-aura" style={{ "--role-color": roleColor(card.role) } as React.CSSProperties} aria-hidden="true">
            <i>✦</i><i>✦</i><i>•</i><i>✦</i><i>•</i><i>✦</i>
          </div>
        </div>
      )}
    </div>
  );
}

function RevealCards({ cards, flipped, lang, muted, reduceMotion, onFlip }: {
  cards: DealCard[];
  flipped: Record<number, boolean>;
  lang: Lang;
  muted: boolean;
  reduceMotion: boolean;
  onFlip: (index: number) => void;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const opened = cards.filter((_, index) => flipped[index]);
  // Turning a card removes its button, so the keyboard moves on to the next card, then to Continue.
  useEffect(() => {
    if (opened.length === 0) return;
    const next = stage.current?.querySelector<HTMLElement>(".deck-back-card")
      ?? stage.current?.closest("dialog")?.querySelector<HTMLElement>(".deal-ritual__actions .button");
    next?.focus({ preventScroll: true });
  }, [opened.length]);
  return (
    <div className="deal-flip-stage" ref={stage}>
      <p className="visually-hidden" aria-live="polite">{opened.map((card) => ROLES[card.role].name).join(", ")}</p>
      <div className="deal-flip-grid">
        {cards.map((card, index) => (
          <FlipCard key={card.index} card={card} index={index} flipped={Boolean(flipped[index])} lang={lang} muted={muted} reduceMotion={reduceMotion} onFlip={onFlip} />
        ))}
      </div>
    </div>
  );
}

function RevealContinue({ cards, flipped, lang, onDone }: {
  cards: DealCard[];
  flipped: Record<number, boolean>;
  lang: Lang;
  onDone: () => void;
}) {
  const flippedCount = cards.filter((_, index) => flipped[index]).length;
  const allFlipped = cards.length === 0 || flippedCount >= cards.length;
  return (
    <button type="button" className="button button--primary" disabled={!allFlipped} onClick={onDone}>
      {allFlipped
        ? <>{TEXT[lang].dealContinue} <ArrowRight size={16} /></>
        : m["deal.flip_all_progress"]({ flipped: flippedCount, total: cards.length })}
    </button>
  );
}

function DealFooter({ stage, lang, firstPlayer, cards, flipped, onDone }: {
  stage: DealStage;
  lang: Lang;
  firstPlayer: GameView["players"][number] | undefined;
  cards: DealCard[];
  flipped: Record<number, boolean>;
  onDone: () => void;
}) {
  return (
    <div className="deal-ritual__foot">
      {stage === "shuffle" ? (
        <p className="deal-first-player">{m["deal.shuffle_status"]()}</p>
      ) : (
        <div className="deal-ritual__actions">
          <p className="deal-first-player">{TEXT[lang].dealFirstPlayer}: <strong>{firstPlayer?.name ?? ""}</strong></p>
          <RevealContinue cards={cards} flipped={flipped} lang={lang} onDone={onDone} />
        </div>
      )}
    </div>
  );
}

function DealRitual({ game, lang, stage, dealPhase, reduceMotion, muted, cards, flipped, deckStageRef, onSkip, onFlip, onDone }: {
  game: GameView;
  lang: Lang;
  stage: Exclude<DealStage, "prologue">;
  dealPhase: number;
  reduceMotion: boolean;
  muted: boolean;
  cards: DealCard[];
  flipped: Record<number, boolean>;
  deckStageRef: React.RefObject<HTMLDivElement | null>;
  onSkip: () => void;
  onFlip: (index: number) => void;
  onDone: () => void;
}) {
  const th = lang === "th";
  const phaseTitles = [m["deal.phase_court_deck"](), m["deal.phase_shuffling"](), m["deal.phase_dealing"](), m["deal.phase_fate_sealed"]()];
  const title = stage === "shuffle"
    ? (phaseTitles[dealPhase] ?? phaseTitles[phaseTitles.length - 1])
    : m["deal.reveal_title"]();
  const firstPlayer = game.players.find((player) => player.id === game.currentPlayerId);

  return (
    <div className="deal-overlay">
      <section className="deal-ritual" aria-label={th ? TEXT.th.crown : TEXT.en.crown}>
        {stage === "shuffle" && <button type="button" className="deal-skip" onClick={onSkip}>{TEXT[lang].dealSkip}</button>}
        <div className="deal-ritual__title">
          <small>✦ &nbsp; COUP · COURT OF ASHES &nbsp; ✦</small>
          <h2>{title}</h2>
        </div>
        <div className="deal-ritual__stage">
          {stage === "shuffle"
            ? <div className="deck-stage-3d" ref={deckStageRef} aria-hidden="true" />
            : <RevealCards cards={cards} flipped={flipped} lang={lang} muted={muted} reduceMotion={reduceMotion} onFlip={onFlip} />}
        </div>
        <DealFooter stage={stage} lang={lang} firstPlayer={firstPlayer} cards={cards} flipped={flipped} onDone={onDone} />
      </section>
    </div>
  );
}

export function DealOverlay({ game, viewerId, lang, muted, reduceMotion, shuffleOff, onDone }: {
  game: GameView;
  viewerId: string;
  lang: Lang;
  muted: boolean;
  reduceMotion: boolean;
  shuffleOff: boolean;
  onDone: () => void;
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
  const flipCard = (index: number) => setFlipped((previous) => ({ ...previous, [index]: true }));
  const skip = () => setStage(afterPrologue);
  const reveal = () => setStage("reveal");

  return stage === "prologue" ? (
    <DealPrologue lang={lang} countdown={countdown} beat={beat} playerCount={game.players.length} canvasRef={canvasRef} onSkip={skip} />
  ) : (
    <DealRitual
      game={game}
      lang={lang}
      stage={stage}
      dealPhase={dealPhase}
      reduceMotion={reduceMotion}
      muted={muted}
      cards={ownCards}
      flipped={flipped}
      deckStageRef={deckStageRef}
      onSkip={reveal}
      onFlip={flipCard}
      onDone={onDone}
    />
  );
}
