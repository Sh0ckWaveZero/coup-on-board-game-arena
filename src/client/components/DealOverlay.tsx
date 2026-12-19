import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, ChevronsRight, Crown } from "lucide-react";
import { ROLES, TEXT, type GameView, type Lang } from "../../shared/engine";
import { playCue } from "../audio";
import { applyHoloAtPoint, clearHoloTilt, getStoredGyroEnabled, isGyroGranted, subscribeGyroTilt } from "../gyro";
import { holoPointerLeave, holoPointerMove, RoleCard } from "./RoleCard";

function drawCitadel(canvas: HTMLCanvasElement, started: number, duration: number, still: boolean) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  let w = 0, h = 0, frame = 0, last = 0;
  let seed = 1402;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const stars = Array.from({ length: 180 }, () => [rnd(), rnd(), rnd()]);
  const layers = Array.from({ length: 4 }, () => document.createElement("canvas"));

  function resize() {
    w = canvas.clientWidth || window.innerWidth;
    h = canvas.clientHeight || window.innerHeight;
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

export function DealOverlay({
  game,
  viewerId,
  lang,
  muted,
  reduceMotion,
  onDone,
}: {
  game: GameView;
  viewerId: string;
  lang: Lang;
  muted: boolean;
  reduceMotion: boolean;
  onDone: () => void;
}) {
  const [stage, setStage] = useState<"prologue" | "shuffle" | "reveal">(reduceMotion ? "reveal" : "prologue");
  const [countdown, setCountdown] = useState(5);
  const [beat, setBeat] = useState(0);
  const [dealPhase, setDealPhase] = useState(0);
  const [flipped, setFlipped] = useState<Record<number, boolean>>({});
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const deckStageRef = useRef<HTMLDivElement>(null);
  const playersRef = useRef(game.players);
  useLayoutEffect(() => {
    playersRef.current = game.players;
  });

  const t = (key: string) => TEXT[lang][key] ?? TEXT.en[key] ?? key;
  const viewer = game.players.find((p) => p.id === viewerId);
  const firstPlayer = game.players.find((p) => p.id === game.currentPlayerId);
  const ownCards = (viewer?.influence ?? []).filter((c): c is { index: number; role: NonNullable<typeof c.role>; faceUp: boolean } => Boolean(c.role));

  useEffect(() => {
    if (stage !== "prologue") return;
    void import("../deck3d").catch(() => {});
    const duration = 4500;
    const started = performance.now();
    playCue("bell", muted);
    const stopCanvas = canvasRef.current ? drawCitadel(canvasRef.current, started, duration, reduceMotion) : () => {};
    const interval = window.setInterval(() => {
      const elapsed = performance.now() - started;
      setCountdown(Math.max(0, Math.ceil((duration - elapsed) / 1000)));
      if (elapsed >= 2200) setBeat(1);
    }, 90);
    const timer = window.setTimeout(() => setStage("shuffle"), duration);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timer);
      stopCanvas();
    };
  }, [stage, muted, reduceMotion]);

  useEffect(() => {
    if (stage !== "shuffle" || !deckStageRef.current) return;
    const host = deckStageRef.current;
    const players = playersRef.current;
    const myIndex = Math.max(0, players.findIndex((p) => p.id === viewerId));
    playCue("deal", muted);
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    void import("../deck3d")
      .then(({ startThreeDeckShuffle }) => {
        if (cancelled) return;
        cleanup = startThreeDeckShuffle(
          host,
          players.map((p) => ({ id: p.id, name: p.name })),
          myIndex,
          (phase) => setDealPhase(phase),
          (kind) => playCue(kind, muted),
          () => {
            playCue("coin", muted);
            setStage("reveal");
          },
          reduceMotion,
        );
      })
      .catch(() => {
        if (!cancelled) setStage("reveal");
      });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [stage, game.players.length, viewerId, muted, reduceMotion]);

  useEffect(() => {
    if (stage !== "reveal" || reduceMotion || !getStoredGyroEnabled() || !isGyroGranted()) return;
    const selector = ".deal-flip-grid .holo-card";
    const resetCards = () => {
      document.querySelectorAll<HTMLElement>(selector).forEach((el) => clearHoloTilt(el));
    };
    const stop = subscribeGyroTilt(
      (x, y) => {
        document.querySelectorAll<HTMLElement>(selector).forEach((el) => applyHoloAtPoint(el, x, y, true));
      },
      resetCards,
    );
    return () => {
      stop();
      resetCards();
    };
  }, [stage, reduceMotion]);

  const phaseTitles = lang === "th"
    ? ["สำรับราชสำนัก", "กำลังสับไพ่", "แจกไพ่ให้ทุกคน", "ชะตาถูกกำหนดแล้ว"]
    : ["The Court Deck", "Shuffling the Deck", "Dealing to the Court", "Your Fate is Sealed"];

  if (stage === "prologue") {
    return (
      <div className="deal-overlay">
        <section className="prologue" aria-label={t("crown")}>
          <canvas ref={canvasRef} aria-hidden="true" />
          <div className="prologue__story">
            <div className="prologue__chapter">✦ &nbsp; COUP · COURT OF ASHES &nbsp; ✦</div>
            <h2>{lang === "th" ? "ราชสำนักแห่งเถ้าถ่าน" : "Court of Ashes"}</h2>
            <div className="prologue__prophecy is-whisper" key={beat}>
              {beat === 0
                ? (lang === "th"
                    ? `คืนนี้ ผู้ทรงอิทธิพล ${game.players.length} คนมารวมตัวกันในราชสำนัก`
                    : `Tonight, ${game.players.length} rivals gather in the court of secrets`)
                : (lang === "th"
                    ? "มีเพียงหนึ่งเดียวเท่านั้น… ที่จะครองบัลลังก์"
                    : "Only one… will remain standing")}
            </div>
          </div>
          <div className="prologue__time">
            {lang === "th" ? `เริ่มแจกไพ่ใน ${countdown} วินาที` : `Dealing cards in ${countdown}s`}
          </div>
          <button type="button" className="prologue__skip" onClick={() => setStage("shuffle")}>
            {lang === "th" ? "ข้ามบทนำ" : "Skip intro"} <ChevronsRight size={16} />
          </button>
          <div className="prologue__progress" />
        </section>
      </div>
    );
  }

  return (
    <div className="deal-overlay">
      <section className="deal-ritual" aria-label={t("crown")}>
        {stage === "shuffle" && (
          <button type="button" className="deal-skip" onClick={() => setStage("reveal")}>
            {t("dealSkip")}
          </button>
        )}
        <div className="deal-ritual__title">
          <small>✦ &nbsp; COUP · COURT OF ASHES &nbsp; ✦</small>
          <h2>{stage === "shuffle" ? phaseTitles[dealPhase] : (lang === "th" ? "เปิดไพ่อิทธิพลของคุณ" : "Reveal Your Influence")}</h2>
        </div>

        <div className="deal-ritual__stage">
          {stage === "shuffle" ? (
            <div className="deck-stage-3d" ref={deckStageRef} aria-hidden="true" />
          ) : (
            <div className="deal-flip-stage">
              <div className="deal-flip-grid">
                {ownCards.map((card, idx) => (
                  <div className="deal-flip-slot" key={card.index}>
                    {!flipped[idx] ? (
                      <button
                        type="button"
                        className="deck-back-card holo-card"
                        data-no-tap
                        onPointerDown={(e) => holoPointerMove(e, reduceMotion)}
                        onPointerMove={(e) => holoPointerMove(e, reduceMotion)}
                        onPointerUp={holoPointerLeave}
                        onPointerCancel={holoPointerLeave}
                        onPointerLeave={holoPointerLeave}
                        onClick={() => {
                          playCue("reveal", muted);
                          setFlipped((prev) => ({ ...prev, [idx]: true }));
                        }}
                      >
                        <span className="holo-sheen" aria-hidden="true" />
                        <span className="holo-glare" aria-hidden="true" />
                        <span className="deck-back-card__crest"><Crown size={24} /></span>
                        <span className="deck-back-card__label">{lang === "th" ? "แตะเพื่อพลิกไพ่" : "Tap to flip"}</span>
                      </button>
                    ) : (
                      <div className="deal-flip-face">
                        <RoleCard role={card.role} lang={lang} compact reduceMotion={reduceMotion} />
                        <div className="deal-aura" style={{ "--role-color": ROLES[card.role].color } as React.CSSProperties} aria-hidden="true">
                          <i>✦</i><i>✦</i><i>•</i><i>✦</i><i>•</i><i>✦</i>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="deal-ritual__foot">
          {stage === "shuffle" ? (
            <p className="deal-first-player">
              {lang === "th" ? "กำลังสุ่มแจกไพ่อิทธิพลให้ผู้เล่นทุกคน…" : "Randomly dealing secret influence to every seat…"}
            </p>
          ) : (() => {
            const flippedCount = ownCards.filter((_, idx) => flipped[idx]).length;
            const allFlipped = ownCards.length === 0 || flippedCount >= ownCards.length;
            return (
              <div className="deal-ritual__actions">
                <p className="deal-first-player">
                  {t("dealFirstPlayer")}: <strong>{firstPlayer?.name ?? ""}</strong>
                </p>
                <button
                  type="button"
                  className="button button--primary"
                  disabled={!allFlipped}
                  onClick={onDone}
                >
                  {allFlipped
                    ? (<>{t("dealContinue")} <ArrowRight size={16} /></>)
                    : (lang === "th"
                        ? `แตะเปิดไพ่ให้ครบ (${flippedCount} / ${ownCards.length})`
                        : `Flip all cards (${flippedCount} / ${ownCards.length})`)}
                </button>
              </div>
            );
          })()}
        </div>
      </section>
    </div>
  );
}
