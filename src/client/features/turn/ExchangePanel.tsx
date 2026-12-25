import { Crown } from "lucide-react";
import { ROLES, type Lang, type RoleId } from "../../../shared/engine";
import { holoPointerLeave, holoPointerMove, RoleCard } from "../../components/RoleCard";
import { m } from "../../../paraglide/messages";
import { InspectableChoice, VerdictActions, VerdictPanel } from "./verdict";
import type { TurnResponsePanelProps } from "./turnModel";
import { actionTiles } from "./actionArt";
import { useExchangePool, type PoolCard } from "./useExchangePool";

function exchangeCopy(drawCount: number, needCount: number, hasDrawn: boolean, allDrawsFlipped: boolean) {
  const one = drawCount === 1;
  const count = { count: drawCount };
  if (!hasDrawn) {
    return {
      title: one ? m["turn.exchange_draw_title_one"](count) : m["turn.exchange_draw_title_other"](count),
      line: one ? m["turn.exchange_draw_hint_one"](count) : m["turn.exchange_draw_hint_other"](count),
    };
  }
  const flipHint = one ? m["turn.exchange_flip_hint_one"]() : m["turn.exchange_flip_hint_other"](count);
  return {
    title: one ? m["turn.exchange_drew_one"](count) : m["turn.exchange_drew_other"](count),
    line: allDrawsFlipped ? m["turn.exchange_pick_hint"]({ need: needCount }) : flipHint,
  };
}

function poolCardLabel({ role, drawIndex, picked }: PoolCard) {
  const name = { role: ROLES[role].name };
  if (picked) return m["turn.exchange_keep"](name);
  return drawIndex === null ? m["turn.exchange_in_hand"](name) : m["turn.exchange_new"](name);
}

function DeckDraw({ drawCount, reduceMotion, onDraw }: { drawCount: number; reduceMotion: boolean; onDraw: () => void }) {
  return (
    <div className="deck-draw-stage">
      <button
        type="button"
        className="deck-draw-stack holo-card"
        data-no-tap
        onPointerMove={(e) => holoPointerMove(e, reduceMotion)}
        onPointerLeave={holoPointerLeave}
        onClick={onDraw}
      >
        <span className="deck-draw-stack__shadow" aria-hidden="true" />
        <span className="deck-draw-stack__mid" aria-hidden="true" />
        <span className="deck-draw-stack__top">
          <span className="holo-sheen" aria-hidden="true" />
          <span className="holo-glare" aria-hidden="true" />
          <span className="deck-back-card__crest"><Crown size={24} /></span>
          <strong>{drawCount === 1 ? m["turn.exchange_deck_draw_one"]({ count: drawCount }) : m["turn.exchange_deck_draw_other"]({ count: drawCount })}</strong>
        </span>
      </button>
    </div>
  );
}

interface PoolChoiceProps {
  card: PoolCard;
  canPick: boolean;
  lang: Lang;
  reduceMotion: boolean;
  onInspectRole: TurnResponsePanelProps["onInspectRole"];
  onTap: (card: PoolCard) => void;
}

function HandChoice({ card, canPick, lang, reduceMotion, onInspectRole, onTap }: PoolChoiceProps) {
  return (
    <InspectableChoice role={card.role} onInspectRole={onInspectRole}>
      <button type="button" className={`proof-choice${card.picked ? " is-picked" : ""}`} aria-pressed={card.picked} disabled={!canPick} onClick={() => onTap(card)}>
        <RoleCard role={card.role} lang={lang} compact showAbility={false} reduceMotion={reduceMotion} />
        <span>{poolCardLabel(card)}</span>
      </button>
    </InspectableChoice>
  );
}

/**
 * A drawn card is one rigid card with two faces: tapping turns it over in place,
 * so its back and its face share the same box as the cards already in hand.
 */
function DrawnChoice({ card, canPick, lang, reduceMotion, onInspectRole, onTap }: PoolChoiceProps) {
  const { revealed, picked } = card;
  return (
    <InspectableChoice role={card.role} inspectable={revealed} onInspectRole={onInspectRole}>
      <button
        type="button"
        className={`proof-choice exchange-draw${revealed ? " is-flipped" : ""}${picked ? " is-picked" : ""}`}
        data-no-tap={revealed ? undefined : true}
        aria-pressed={revealed ? picked : undefined}
        // Not `disabled`: that would throw away the keyboard focus the moment the card turns over.
        aria-disabled={revealed && !canPick}
        onClick={() => onTap(card)}
      >
        <span className="exchange-flip">
          <span className="exchange-flip__inner">
            <span className="exchange-flip__face exchange-flip__face--back" aria-hidden={revealed}>
              <span
                className="deck-back-card deck-back-card--inline holo-card"
                onPointerMove={(e) => holoPointerMove(e, reduceMotion || revealed)}
                onPointerLeave={holoPointerLeave}
              >
                <span className="holo-sheen" aria-hidden="true" />
                <span className="holo-glare" aria-hidden="true" />
                <span className="deck-back-card__crest"><Crown size={20} /></span>
              </span>
              <span className="exchange-flip__foot" aria-hidden="true" />
            </span>
            <span className="exchange-flip__face exchange-flip__face--front" aria-hidden={!revealed}>
              <RoleCard role={card.role} lang={lang} compact showAbility={false} reduceMotion={reduceMotion} />
            </span>
          </span>
        </span>
        <span className="exchange-tag">
          <span className="exchange-tag__back" aria-hidden={revealed}>{m["turn.exchange_drawn_tag"]()}</span>
          <span className="exchange-tag__front" aria-hidden={!revealed}>{poolCardLabel(card)}</span>
        </span>
      </button>
    </InspectableChoice>
  );
}

function ExchangePool({ draw, ...props }: TurnResponsePanelProps & { draw: readonly RoleId[] }) {
  const { game, lang, reduceMotion, t, onInspectRole, onExchange, hasDrawnExchange, keptPoolIndices } = props;
  const { poolCards, needCount, allDrawsFlipped, canFinish, drawCards, tapCard, finish } = useExchangePool(draw, props);
  return (
    <VerdictPanel
      game={game}
      tile={game.reformation ? 11 : actionTiles.exchange}
      detail={m["turn.exchange_detail"]()}
      {...exchangeCopy(draw.length, needCount, hasDrawnExchange, allDrawsFlipped)}
    >
      {!hasDrawnExchange ? (
        <DeckDraw drawCount={draw.length} reduceMotion={reduceMotion} onDraw={drawCards} />
      ) : (
        <div className="exchange-pool">
          {poolCards.map((card) => {
            const Choice = card.drawIndex === null ? HandChoice : DrawnChoice;
            return <Choice key={card.key} card={card} canPick={allDrawsFlipped} lang={lang} reduceMotion={reduceMotion} onInspectRole={onInspectRole} onTap={tapCard} />;
          })}
        </div>
      )}
      <VerdictActions answers={[
        { icon: "quiet", label: t("keepCurrent"), tone: "quiet", onClick: () => onExchange(null) },
        {
          icon: "choose",
          label: `${t("finishSwap")} (${keptPoolIndices.length}/${needCount})`,
          tone: "primary",
          disabled: !canFinish,
          onClick: finish,
        },
      ]} />
    </VerdictPanel>
  );
}

export function ExchangeResponsePanel(props: TurnResponsePanelProps) {
  const { game } = props;
  if (game.phase !== "exchange" || !game.pending?.draw) return null;
  return <ExchangePool {...props} draw={game.pending.draw} />;
}
