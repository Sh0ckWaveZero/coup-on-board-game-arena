import { Suspense, lazy } from "react";
import { m } from "../../../paraglide/messages";
import { ArrowRight, Crown, Eye } from "lucide-react";
import type { GameView } from "../../../shared/engine";
import { useAppView } from "../../app/appView";
import type { Player } from "./SeatGrid";

const LazyMatchSummary = lazy(() => import("./MatchSummary").then((m) => ({ default: m.MatchSummary })));

export function GameToast() {
  const { toast } = useAppView();
  return toast && <p className={toast.isError ? "inline-error" : "inline-notice"}>{toast.text}</p>;
}

export function GameSpectatorBanner() {
  const { roomId, isSpectator, joinPending, cancelJoin, sendRoom, t } = useAppView();
  if (!isSpectator) return null;
  return (
    <section className="spectator-banner spectator-banner--game">
      <span>
        <Eye size={15} />{" "}
        {m["app.spectator_mode_notice"]()}
      </span>
      {joinPending?.by === "spectator" ? (
        <>
          <span role="status">
            <strong>{t(joinPending.forGame ? "joinWaitingGame" : "joinWaiting")}</strong>{" "}
            {t(joinPending.forGame ? "joinWaitingGameHint" : "joinWaitingHint")}
          </span>
          <button type="button" className="button button--quiet" onClick={cancelJoin}>{t("cancel")}</button>
        </>
      ) : roomId && (
        <button type="button" className="button button--primary" onClick={() => sendRoom("join-as-player")}>
          {m["app.join_next_round"]()} <ArrowRight size={14} />
        </button>
      )}
    </section>
  );
}

interface GameWinnerBannerProps {
  game: GameView;
  winnerPlayer: Player | null | undefined;
  iWon: boolean;
  endHeading: string;
}

export function GameWinnerBanner({ game, winnerPlayer, iWon, endHeading }: GameWinnerBannerProps) {
  const {
    lang, roomId, myId, isHost, lobby, lobbyFirstId, t, sendRoom, restartGame, playAgainSolo, isWinner,
    shuffleChoice,
  } = useAppView();
  if (!isWinner) return null;
  return (
    <>
      <section className={`winner-banner${iWon ? " is-victory" : ""}`} aria-live="polite">
        {iWon && (
          <div key={`victory-${game.winnerId}`} className="victory-celebration" aria-hidden="true">
            {Array.from({ length: 8 }, (_, index) => <i key={index} className="victory-celebration__star">✦</i>)}
          </div>
        )}
        <span className="winner-sigil" aria-hidden="true"><Crown size={28} /></span>
        <div className="winner-banner__copy">
          <p className="eyebrow">{endHeading}</p>
          <h2>{winnerPlayer?.name ?? ""}</h2>
          <p>{t("winner")}</p>
        </div>
        <div className="winner-banner__actions">
          {roomId ? (
            isHost ? (
              <button
                type="button"
                className="button button--primary"
                onClick={() => { sendRoom("rematch", { firstPlayerId: lobbyFirstId, reformation: Boolean(lobby?.reformation ?? game.reformation), shuffle: shuffleChoice }); }}
              >
                {m["app.rematch_in_room"]()} <ArrowRight size={16} />
              </button>
            ) : (
              <p className="waiting-note"><i className="live-dot" />{m["app.waiting_for_host_rematch"]()}</p>
            )
          ) : (
            <button type="button" className="button button--primary" onClick={playAgainSolo}>
              {t("anotherRound")} <ArrowRight size={16} />
            </button>
          )}
          {roomId && (
            <button type="button" className="button button--quiet" onClick={restartGame}>
              {m["app.leave_room"]()}
            </button>
          )}
        </div>
      </section>
      <Suspense fallback={null}>
        <LazyMatchSummary game={game} viewerId={myId} lang={lang} />
      </Suspense>
    </>
  );
}

export function GameAfkBanner() {
  const { roomId, myId, isSpectator, afkIds, sendRoom, isWinner } = useAppView();
  if (!roomId || isWinner || isSpectator || !afkIds.includes(myId)) return null;
  return (
    <section className="afk-banner">
      <div>
        <p className="eyebrow">{m["app.afk_eyebrow"]()}</p>
        <p>{m["app.afk_notice"]()}</p>
      </div>
      <button type="button" className="button button--primary" onClick={() => sendRoom("resume-control")}>
        {m["app.resume_control"]()} <ArrowRight size={15} />
      </button>
    </section>
  );
}
