import { m } from "../../../paraglide/messages";
import { ArrowRight, Eye } from "lucide-react";
import type { GameView } from "../../../shared/engine";
import { ChronicleBadge } from "./ChronicleBadge";
import { useAppView } from "../../app/appView";
import type { Player } from "./SeatGrid";
import { PlayerHandPanel } from "./PlayerHandPanel";

interface GameDockProps {
  game: GameView;
  hand: Player | undefined;
  handCoins: number;
  waitText: string;
  unopenedSlotSet: Set<number>;
  waitingPhaseLabel: string;
}

export function GameDock({ game, hand, handCoins, waitText, unopenedSlotSet, waitingPhaseLabel }: GameDockProps) {
  const { isSpectator, isWinner } = useAppView();
  return (
    <div className={`play-dock play-dock--clean${!isWinner && !isSpectator ? " play-dock--mobile-hud" : ""}`}>
      {isSpectator ? (
        <SpectatorDockStatus waitText={waitText} />
      ) : (
        <div className="play-dock__hud">
          <PlayerHandPanel hand={hand} handCoins={handCoins} unopenedSlotSet={unopenedSlotSet} />
          {!isWinner && <GameTurnStatus waitText={waitText} waitingPhaseLabel={waitingPhaseLabel} />}
        </div>
      )}
      <ChroniclePanel game={game} />
    </div>
  );
}

function SpectatorDockStatus({ waitText }: { waitText: string }) {
  const { restartGame } = useAppView();
  return (
    <div className="play-dock__hud">
      <section className="turn-status-bar">
        <div className="decision-idle"><Eye size={15} /><span>{waitText}</span></div>
        <button type="button" className="button button--quiet" onClick={restartGame}>
          {m["app.leave_spectate"]()}
        </button>
      </section>
    </div>
  );
}

function GameTurnStatus({ waitText, waitingPhaseLabel }: { waitText: string; waitingPhaseLabel: string }) {
  const { needsMyInput, isMyAction, t, setTurnModalHidden } = useAppView();
  return (
    <section className={`turn-status-bar${needsMyInput ? " is-ready" : ""}`}>
      {needsMyInput ? (
        <>
          <div className="turn-status-bar__copy">
            <span className="eyebrow">{t("yourTurn")}</span>
            <span>{isMyAction ? t("chooseAction") : waitingPhaseLabel}</span>
          </div>
          <button type="button" className="button button--primary" onClick={() => setTurnModalHidden(false)}>
            {isMyAction ? t("openTurnModal") : t("openDecisionModal")} <ArrowRight size={15} />
          </button>
        </>
      ) : (
        <div className="decision-idle"><i className="live-dot" /><span>{waitText}</span></div>
      )}
    </section>
  );
}

function ChroniclePanel({ game }: { game: GameView }) {
  const { chronicleItems } = useAppView();
  return (
    <section className="chronicle">
      <div className="panel-card__heading">
        <span className="eyebrow">03 / {m["app.chronicle_eyebrow"]()}</span>
        <span className="chronicle-counter">{String(game.log.length).padStart(2, "0")}</span>
      </div>
      <div className="chronicle-list" role="region" aria-label={m["app.chronicle"]()} tabIndex={0}>
        {chronicleItems.map((entry) => (
          <p key={entry.key} className={`chronicle-entry chronicle-entry--${entry.kind}${entry.isLatest ? " is-latest" : ""}`}>
            <ChronicleBadge kind={entry.kind} line={entry.line} />
            <span className="chronicle-text">{entry.nodes}</span>
          </p>
        ))}
      </div>
    </section>
  );
}
