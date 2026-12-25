import { useMemo, useState, type CSSProperties } from "react";
import { m } from "../../../paraglide/messages";
import { Crown } from "lucide-react";
import { ACTIONS, ROLES, CREST_COUNT, type GameView } from "../../../shared/engine";
import { SunCoin } from "../../components/SunCoin";
import { HouseCrest } from "../../components/HouseCrest";
import { PlayerHistoryModal } from "./PlayerHistoryModal";
import { CardBack, FactionCard, RoleCard } from "../../components/RoleCard";
import { SeatWaitBadge } from "./TurnCountdown";
import { playerColor, roleColor } from "../../lib/theme";
import { useAppView } from "../../app/appView";

export type Player = GameView["players"][number];

export interface GameTableProps {
  game: GameView;
  hand: Player | undefined;
  waitingPlayerId: string | null | undefined;
  waitingPhaseLabel: string;
  afkIdSet: Set<string>;
  activeFactionCount: number;
  activeActionObj: (typeof ACTIONS)[number];
  activeActionTargetsRival: boolean;
  tableTurnText: string;
  liveMoveText: string;
}

export function SeatGrid(props: GameTableProps) {
  const { game, hand, waitingPlayerId, waitingPhaseLabel, afkIdSet, activeFactionCount, activeActionObj, activeActionTargetsRival } = props;
  const {
    lang, reduceMotion, roomId, myId, turnDeadline, scores, seatReactions, selectedTarget, setSelectedTarget,
    setTurnModalHidden, t, handleInspectRole, isWinner, isMyAction, rosterPlayers,
  } = useAppView();
  const [historyPlayerId, setHistoryPlayerId] = useState<string | null>(null);
  const gamePlayerIds = useMemo(() => new Set(game.players.map((p) => p.id)), [game.players]);
  const queuedPlayers = useMemo(
    () => (isWinner && roomId ? rosterPlayers.filter((p) => !gamePlayerIds.has(p.id)) : []),
    [isWinner, roomId, rosterPlayers, gamePlayerIds],
  );
  const freeCrests = Array.from({ length: CREST_COUNT }, (_, crest) => crest)
    .filter((crest) => !game.players.some((player) => player.crest === crest));
  return (
    <>
      {historyPlayerId && (
        <PlayerHistoryModal game={game} playerId={historyPlayerId} lang={lang} onClose={() => setHistoryPlayerId(null)} />
      )}
      <div className="seat-grid" data-seats={game.players.length + queuedPlayers.length}>
        {game.players.map((player, seatIdx) => {
          const remaining = player.influence.filter((card) => !card.faceUp).length;
          const seatIsWinner = Boolean(isWinner && game.winnerId === player.id);
          const active = !isWinner && game.currentPlayerId === player.id;
          const isNext = !isWinner && player.alive && game.nextPlayerId === player.id && !active;
          const isWaiting = waitingPlayerId === player.id;
          const isYou = player.id === myId;
          const factionRestricted = game.reformation && activeFactionCount > 1 && activeActionObj.id !== "convertOther";
          const targetable = isMyAction && !isYou && player.alive && activeActionTargetsRival && (!factionRestricted || player.faction !== hand?.faction);
          const targeted = targetable && selectedTarget === player.id;
          return (
            <div
              key={player.id}
              data-seat-player={player.id}
              className={`seat-card${active ? " is-active" : ""}${isNext ? " is-next" : ""}${seatIsWinner ? " is-winner" : ""}${isWaiting ? " is-waiting-action" : ""}${isYou ? " is-you" : ""}${player.alive ? "" : " is-out"}${targetable ? " is-targetable" : ""}${targeted ? " is-targeted" : ""}`}
              role={targetable ? "button" : "article"}
              tabIndex={targetable ? 0 : undefined}
              aria-pressed={targetable ? targeted : undefined}
              onClick={targetable ? () => { setSelectedTarget(player.id); setTurnModalHidden(false); } : undefined}
              onKeyDown={targetable ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelectedTarget(player.id); setTurnModalHidden(false); } } : undefined}
            >
              {isWaiting && <span className="seat-waiting-scan" aria-hidden="true" />}
              {seatIsWinner && (
                <span className="seat-winner-aura" aria-hidden="true">
                  <i>✦</i><i>✦</i><i>•</i><i>✦</i><i>✦</i>
                </span>
              )}
              {seatReactions[player.id] && (
                <span key={seatReactions[player.id].id} className="seat-reaction-bubble" aria-hidden="true">
                  {seatReactions[player.id].emoji}
                </span>
              )}
              <div className="seat-card__head" style={{ "--player-color": playerColor(player.crest) } as CSSProperties}>
                <button
                  type="button"
                  className="seat-monogram seat-history-trigger"
                  aria-label={m["app.view_player_history"]({ name: player.name })}
                  aria-describedby={`crest-stats-${seatIdx}`}
                  onClick={(e) => { e.stopPropagation(); setHistoryPlayerId(player.id); }}
                  onKeyDown={(e) => e.stopPropagation()}
                >
                  <HouseCrest crest={player.crest} damaged={remaining < player.influence.length} winner={seatIsWinner} />
                </button>
                <span className="crest-stats" role="tooltip" id={`crest-stats-${seatIdx}`}>
                  {m["app.crest_stats"]({ coins: player.coins, left: remaining, total: player.influence.length })}
                  <b>{m["app.view_history"]()} →</b>
                </span>
                <div className="seat-name">
                  <strong>
                    <span className="seat-player">
                      {player.name}
                    </span>
                    <span className="seat-tags">
                      {isYou && <> <em>{t("you")}</em></>}
                      {roomId && (scores[player.id] ?? 0) > 0 && (
                        <span className="seat-wins" title={m["app.wins"]()}>★ {scores[player.id]}</span>
                      )}
                      {afkIdSet.has(player.id) && <span className="seat-afk">AFK · BOT</span>}
                    </span>
                    {player.faction && (
                      <span className={`faction-badge faction-badge--${player.faction}`}>
                        {player.faction === "loyalist" ? m["app.faction_loyalist"]() : m["app.faction_reformist"]()}
                      </span>
                    )}
                  </strong>
                  {seatIsWinner ? (
                    <span className="seat-winner-pill">
                      <Crown size={12} />
                      <span className="seat-winner-pill__full">{m["app.court_victor"]()}</span>
                      <span className="seat-winner-pill__short">{m["app.court_victor_short"]()}</span>
                    </span>
                  ) : isWaiting ? (
                    <SeatWaitBadge
                      deadline={roomId && !isWinner ? turnDeadline : null}
                      label={waitingPhaseLabel}
                    />
                  ) : (
                    <small>{!player.alive ? t("eliminated") : active ? (isYou ? t("yourTurn") : t("activeTurn")) : isNext ? <span className="seat-next-pill">{t("nextTurn")}</span> : `${t("seat")} ${String(seatIdx + 1).padStart(2, "0")}`}</small>
                  )}
                </div>
                <span className="seat-coin"><SunCoin size={26} /><b>{player.coins}</b></span>
              </div>
              <div className="influence-row">
                {game.reformation && player.faction && <FactionCard faction={player.faction} lang={lang} />}
                {player.influence.map((card) =>
                  card.role ? (
                    <div
                      key={card.index}
                      className="influence-face"
                      title={card.faceUp ? `${ROLES[card.role].name} (${m["app.card_eliminated"]()})` : ROLES[card.role].name}
                    >
                      <RoleCard
                        role={card.role}
                        lang={lang}
                        compact
                        micro
                        revealed={card.faceUp}
                        reduceMotion={reduceMotion}
                        onInspect={!targetable ? handleInspectRole : undefined}
                      />
                    </div>
                  ) : (
                    <CardBack key={card.index} tiny label={t("hidden")} />
                  ),
                )}
              </div>
              {(game.claimHistory?.[player.id]?.length ?? 0) > 0 && (
                <div className="seat-claims" aria-label={m["app.claimed_roles"]()}>
                  <span className="seat-claims__label">{m["app.claims_label"]()}</span>
                  {game.claimHistory[player.id].map((r) => (
                    <span
                      key={r}
                      className="seat-claim-chip"
                      style={{ "--role-color": roleColor(r) } as CSSProperties}
                    >
                      {ROLES[r].name}
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {queuedPlayers.map((qp, idx) => {
          const crest = freeCrests[idx % freeCrests.length] ?? idx;
          const isYou = qp.id === myId;
          return (
            <div
              key={qp.id}
              data-seat-player={qp.id}
              className={`seat-card is-queued${isYou ? " is-you" : ""}`}
              role="article"
            >
              {seatReactions[qp.id] && (
                <span key={seatReactions[qp.id].id} className="seat-reaction-bubble" aria-hidden="true">
                  {seatReactions[qp.id].emoji}
                </span>
              )}
              <div className="seat-card__head" style={{ "--player-color": playerColor(crest) } as CSSProperties}>
                <span className="seat-monogram" aria-hidden="true">
                  <HouseCrest crest={crest} damaged={false} winner={false} />
                </span>
                <div className="seat-name">
                  <strong>
                    <span className="seat-player">{qp.name}</span>
                    <span className="seat-tags">
                      {isYou && <> <em>{t("you")}</em></>}
                      {(scores[qp.id] ?? 0) > 0 && (
                        <span className="seat-wins" title={m["app.wins"]()}>★ {scores[qp.id]}</span>
                      )}
                    </span>
                  </strong>
                  <span className="seat-queued-pill">{m["app.queued_next_round"]()}</span>
                </div>
              </div>
              <div className="influence-row" aria-hidden="true">
                <span className="seat-queued-slot" />
                <span className="seat-queued-slot" />
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
