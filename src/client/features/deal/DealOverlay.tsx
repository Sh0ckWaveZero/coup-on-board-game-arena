import { useAppView } from "../../app/appView";
import { cardSkin, useFlair } from "../profile/useFlair";
import { useId } from "react";
import { ArrowRight, ChevronsRight, Crown } from "lucide-react";
import { ROLES, TEXT, type GameView, type Lang } from "../../../shared/engine";
import { playCue } from "../../audio/audio";
import { holoPointerLeave, holoPointerMove, RoleCard } from "../../components/RoleCard";
import { roleColor } from "../../lib/theme";
import { m } from "../../../paraglide/messages";
import { useDealSequence, useNextCardFocus, type DealCard, type DealStage } from "./useDealSequence";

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
  const opened = cards.filter((_, index) => flipped[index]);
  const stage = useNextCardFocus(opened.length);
  const { myId } = useAppView();
  const flairOf = useFlair();
  return (
    <div className="deal-flip-stage" ref={stage}>
      <p className="visually-hidden" aria-live="polite">{opened.map((card) => ROLES[card.role].name).join(", ")}</p>
      <div className="deal-flip-grid" {...cardSkin(flairOf(myId))}>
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
    ? (phaseTitles[dealPhase] ?? phaseTitles.at(-1))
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
  const { stage, countdown, beat, dealPhase, flipped, ownCards, canvasRef, deckStageRef, flipCard, skip, reveal } =
    useDealSequence({ game, viewerId, muted, reduceMotion, shuffleOff });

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
