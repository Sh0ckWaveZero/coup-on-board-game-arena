import { cardArtSmall } from "../../lib/cardArt";
import { FactionThumb } from "../../components/FactionBadge";
import { SunCoin } from "../../components/SunCoin";
import type { CSSProperties } from "react";
import { ArrowRight, Eye } from "lucide-react";
import { ROLES, type GameView, type RoleId } from "../../../shared/engine";
import { TurnTimerBadge } from "../game/TurnCountdown";
import { roleColor } from "../../lib/theme";
import { m } from "../../../paraglide/messages";
import { AttackEffect } from "./AttackEffect";
import type { IncomingThreat, TurnAvailableAction } from "./turnModel";

type TurnInfluence = { index: number; role: RoleId; faceUp: boolean };

export function TurnHeader({ game, hand, handCoins, isMyAction, effectiveAction, blockRoles, t, turnDeadline, onMinimize, onInspectRole, isAssassinateThreat, threat }: {
  game: GameView;
  hand?: GameView["players"][number];
  handCoins: number;
  isMyAction: boolean;
  effectiveAction: TurnAvailableAction;
  blockRoles: Set<RoleId>;
  t: (key: string) => string;
  turnDeadline: number | null;
  onMinimize: () => void;
  onInspectRole: (role: RoleId) => void;
  isAssassinateThreat: boolean;
  threat: IncomingThreat | null;
}) {
  const influences = (hand?.influence ?? []).filter((card): card is TurnInfluence => Boolean(card.role));
  const coinsLost = threat?.coinsLost ?? 0;
  const cardsAtRisk = threat?.actionId === "examine";
  return (
    <>
      {isAssassinateThreat && <div className="turn-modal__slash" aria-hidden="true" />}
      {threat && !isAssassinateThreat && <div className="turn-modal__glow" aria-hidden="true" />}
      <div className="turn-modal__bar">
        <div className="turn-modal__summary">
          <FactionThumb faction={hand?.faction} />
          <div className="turn-modal__pills">
            {influences.map((card) => {
              const isMatching = !card.faceUp && (
                (isMyAction && effectiveAction.role === card.role) ||
                (game.phase === "block" && blockRoles.has(card.role)) ||
                (game.phase === "prove" && game.currentChallenge?.role === card.role)
              );
              return (
                <button
                  key={card.index}
                  type="button"
                  className={`turn-modal__pill${card.faceUp ? " is-revealed" : ""}${isMatching ? " is-matching" : ""}${cardsAtRisk && !card.faceUp ? " is-at-risk" : ""}`}
                  style={{ "--role-color": roleColor(card.role) } as CSSProperties}
                  onClick={() => onInspectRole(card.role)}
                  aria-label={`${t("inspectCard")}: ${ROLES[card.role].name}`}
                >
                  <img className="turn-modal__thumb" src={cardArtSmall(card.role)} alt="" aria-hidden="true" />
                  <span>{ROLES[card.role].name}</span>
                </button>
              );
            })}
            {threat && threat.actionId !== "steal" && <AttackEffect actionId={threat.actionId} />}
          </div>
          {coinsLost > 0 ? (
            <span className="hand-coins is-at-risk" role="img" aria-label={m["turn.threat_coins"]({ from: handCoins, to: handCoins - coinsLost })}>
              <SunCoin size={22} />
              <AttackEffect actionId="steal" coins={coinsLost} />
              <b>{handCoins}</b><ArrowRight size={15} /><b className="hand-coins__after">{handCoins - coinsLost}</b>
            </span>
          ) : <span className="hand-coins"><SunCoin size={22} /><b>{handCoins}</b></span>}
        </div>
        <div className="turn-modal__bar-right">
          <TurnTimerBadge deadline={turnDeadline} />
          <button type="button" className="button button--quiet turn-modal__peek" onClick={onMinimize}><Eye size={15} /> {t("viewTable")}</button>
        </div>
      </div>
    </>
  );
}
