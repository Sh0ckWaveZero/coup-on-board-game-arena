import { m } from "../../../paraglide/messages";
import { Crown } from "lucide-react";
import { playCue } from "../../audio/audio";
import { SunCoin } from "../../components/SunCoin";
import { CardBack, holoPointerLeave, holoPointerMove, RoleCard } from "../../components/RoleCard";
import { useAppView } from "../../app/appView";
import { cardSkin, useFlair } from "../profile/useFlair";
import type { Player } from "./SeatGrid";

interface PlayerHandPanelProps {
  hand: Player | undefined;
  handCoins: number;
  unopenedSlotSet: Set<number>;
}

export function PlayerHandPanel({ hand, handCoins, unopenedSlotSet }: PlayerHandPanelProps) {
  const { lang, muted, reduceMotion, setUnopenedSlots, t, handleInspectRole, isWinner, myId } = useAppView();
  const flairOf = useFlair();
  return (
    <section className="hand-panel">
      <div className="hand-heading">
        <div>
          <p className="eyebrow">{t("privateHand")}</p>
          <h2>{t("cardHand")}</h2>
        </div>
        <div className="hand-meta">
          <span className="hand-coins"><SunCoin size={22} /><b>{handCoins}</b></span>
          <span className="hand-count">{hand?.influence.filter((c) => !c.faceUp).length ?? 0} / 2</span>
        </div>
      </div>
      <div className="hand-cards" {...cardSkin(flairOf(myId))}>
        {(hand?.influence ?? []).map((card) =>
          card.role && !card.faceUp && !isWinner && unopenedSlotSet.has(card.index) ? (
            <div className="hand-flip" key={card.index}>
              <button
                type="button"
                id={`hand-flip-${card.index}`}
                className="deck-back-card deck-back-card--hand holo-card"
                data-no-tap
                onPointerMove={(e) => holoPointerMove(e, reduceMotion)}
                onPointerLeave={holoPointerLeave}
                onClick={() => {
                  playCue("reveal", muted);
                  setUnopenedSlots((cur) => cur.filter((i) => i !== card.index));
                }}
              >
                <span className="holo-sheen" aria-hidden="true" />
                <span className="holo-glare" aria-hidden="true" />
                <span className="deck-back-card__crest"><Crown size={22} /></span>
              </button>
              <label className="hand-flip__hint" htmlFor={`hand-flip-${card.index}`}>{m["app.new_card_tap_to_flip"]()}</label>
            </div>
          ) : card.role ? (
            <RoleCard
              key={card.index}
              role={card.role}
              lang={lang}
              compact
              showAbility={false}
              revealed={card.faceUp}
              reduceMotion={reduceMotion}
              onInspect={handleInspectRole}
            />
          ) : (
            <CardBack key={card.index} label={t("hidden")} />
          ),
        )}
      </div>
    </section>
  );
}
