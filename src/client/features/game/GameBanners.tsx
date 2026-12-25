import { Suspense, lazy } from "react";
import { m } from "../../../paraglide/messages";
import { ArrowRight, ChevronDown, Crown, Eye, Sparkles, UserPlus } from "lucide-react";
import type { GameView } from "../../../shared/engine";
import { useAppView } from "../../app/appView";
import type { Player } from "./SeatGrid";
import { useRecapOpen } from "./useRecapOpen";

const LazyMatchSummary = lazy(() => import("./MatchSummary").then((m) => ({ default: m.MatchSummary })));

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
  const { recapOpen, toggleRecap } = useRecapOpen();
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
          <p>
            {t("winner")}
            <span className="winner-banner__meta"> · {m["summary.mode_meta"]({ mode: game.reformation ? "Reformation" : "Classic", players: game.players.length, turns: game.turnNumber })}</span>
          </p>
        </div>
        <div className="winner-banner__actions">
          <button type="button" className="button button--quiet recap-toggle" aria-expanded={recapOpen} aria-controls="match-recap" onClick={toggleRecap}>
            <Sparkles size={14} aria-hidden="true" /> {m["summary.eyebrow"]()} <ChevronDown size={16} className="recap-toggle__chevron" aria-hidden="true" />
          </button>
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
          {roomId && isHost && (
            <button type="button" className="button button--quiet" onClick={() => sendRoom("return-to-lobby")}>
              <UserPlus size={14} aria-hidden="true" /> {m["app.back_to_lobby"]()}
            </button>
          )}
          {roomId && (
            <button type="button" className="button button--quiet" onClick={restartGame}>
              {m["app.leave_room"]()}
            </button>
          )}
        </div>
      </section>
      <div id="match-recap" hidden={!recapOpen}>
        {recapOpen && (
          <Suspense fallback={null}>
            <LazyMatchSummary game={game} viewerId={myId} lang={lang} />
          </Suspense>
        )}
      </div>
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
