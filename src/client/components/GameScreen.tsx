import { Fragment, Suspense, lazy, useMemo, useState, type CSSProperties } from "react";
import { m } from "../../paraglide/messages";
import { ArrowRight, Crown, Eye, FastForward } from "lucide-react";
import {
  ACTIONS,
  ROLES,
  answerChallenge,
  chooseInfluence,
  chooseExamineCard,
  chooseStartingFaction,
  completeExamine,
  completeExchange,
  CREST_COUNT,
  formatLog,
  respondBlock,
  respondChallenge,
  respondEmbezzle,
  submitAction,
  type GameState,
  type GameView,
  type RoleId,
} from "../../shared/engine";
import { scoreMood } from "../cues";
import { playCue, type CueKind } from "../audio";
import { SunCoin } from "./SunCoin";
import { DealOverlay } from "./DealOverlay";
import { MediaStrip } from "./MediaStrip";
import { ModalDialog } from "./ModalDialog";
import { HouseCrest } from "./HouseCrest";
import { ChronicleBadge } from "./ChronicleBadge";
import { highlightLogText } from "../logFormat";
import { PlayerHistoryModal } from "./PlayerHistoryModal";
import { CardBack, FactionCard, holoPointerLeave, holoPointerMove, RoleCard, TreasuryReserveCard } from "./RoleCard";
import { SeatWaitBadge, TurnTimerBadge } from "./TurnCountdown";
import { TurnModal, actionArt } from "./TurnModal";
import { playerColor, roleColor } from "../theme";
import { useAppView, LOCAL_ID } from "../appView";
import { RoomUtilities } from "./RoomUtilities";
import { ReplacementDrawModal } from "./ReplacementDrawModal";

const LazyMatchSummary = lazy(() => import("./MatchSummary").then((m) => ({ default: m.MatchSummary })));

const REACTION_EMOJIS = ["🤔", "😂", "😱", "🔥", "👏", "💀"] as const;

type Player = GameView["players"][number];

/** What the table is waiting for. A phase without an entry reads as an exchange. */
const PHASE_LABELS: Partial<Record<GameView["phase"], () => string>> = {
  chooseFaction: m["app.phase_choose_faction"],
  action: m["app.phase_action"],
  challenge: m["app.phase_challenge"],
  block: m["app.phase_block"],
  prove: m["app.phase_prove"],
  loseInfluence: m["app.phase_lose_influence"],
  examineSelect: m["app.phase_examine_select"],
  examine: m["app.phase_examine"],
  embezzleResponse: m["app.phase_embezzle_response"],
};

export function GameScreen() {
  const {
    lang, muted, reduceMotion, shuffleSetting, screen, roomId, myId, isSpectator, livekitEnabled, game,
    turnDeadline, afkIds, selectedAction, setSelectedAction, selectedTarget, setSelectedTarget, turnModalHidden,
    setTurnModalHidden, dealActive, setDealActive, unopenedSlots, setUnopenedSlots, replacementDraw,
    setReplacementDraw, media, matchDeltaRef, activeBluffRef, activeChallengeRef, t, handleInspectRole, runSoloStep,
    sendRoom, isWinner, myTurn, isMyAction, needsMyInput, showTurnModal, handleToggleCamera, handleToggleMic,
  } = useAppView();
  if (screen !== "game" || !game) return null;

  const actor = game.players.find((p) => p.id === game.currentPlayerId);
  const hand = game.players.find((p) => p.id === myId);
  const handCoins = hand?.coins ?? 0;
  const winnerPlayer = isWinner ? game.players.find((p) => p.id === game.winnerId) : null;
  const iWon = isWinner && game.winnerId === myId;
  const endHeading = iWon ? t("endTitle") : m["app.game_over"]();
  const waitingPlayerId = !isWinner
    ? (game.phase === "action" ? game.currentPlayerId : game.currentResponderId)
    : null;
  const waitingPlayer = waitingPlayerId ? game.players.find((p) => p.id === waitingPlayerId) : null;
  const waitingPhaseLabel = (PHASE_LABELS[game.phase] ?? m["app.phase_exchange"])();
  const tableTurnText = isWinner
    ? `${winnerPlayer?.name ?? ""} ${t("winner")}`.trim()
    : waitingPlayer && game.phase !== "action"
      ? `${waitingPlayer.name} · ${waitingPhaseLabel}`
      : `${actor?.name ?? ""} · ${myTurn ? t("yourTurn") : t("activeTurn")}`;
  const nextPlayer = !isWinner && game.nextPlayerId !== game.currentPlayerId && game.nextPlayerId !== waitingPlayerId
    ? game.players.find((p) => p.id === game.nextPlayerId)
    : undefined;
  const tableTurnTextWithNext = nextPlayer
    ? `${tableTurnText} · ${t("nextTurn")}: ${nextPlayer.id === myId ? t("you") : nextPlayer.name}`
    : tableTurnText;
  const waitText = waitingPlayer
    ? m["app.waiting_for_player"]({ name: waitingPlayer.name, phase: waitingPhaseLabel })
    : t("waiting");
  const activeActionObj = handCoins >= 10 ? ACTIONS.find((a) => a.id === "coup")! : ACTIONS.find((a) => a.id === selectedAction) ?? ACTIONS[0];
  const activeActionTargetsRival = activeActionObj.kind.includes("target");
  const activeFactionCount = new Set(game.players.filter((p) => p.alive && p.faction).map((p) => p.faction)).size;
  const liveMoveText = (() => {
    if (isWinner) return `${winnerPlayer?.name ?? ""} ${t("winner")}`.trim();
    const p = game.pending;
    if (!p) {
      const latest = game.log.at(-1);
      return latest ? formatLog(latest, lang) : tableTurnText;
    }
    const nameOf = (id?: string | null) => game.players.find((pl) => pl.id === id)?.name ?? "";
    const actObj = ACTIONS.find((a) => a.id === p.action.id);
    const action = actObj ? (lang === "th" ? actObj.nameTh : actObj.name) : p.action.id;
    const actor = nameOf(p.actorId);
    if (p.blockerId && p.blockRole) {
      return m["app.live_block"]({ blocker: nameOf(p.blockerId), actor, action, role: ROLES[p.blockRole].name });
    }
    const claim = p.role ? `${m["app.live_claims"]({ role: ROLES[p.role].name })} · ` : "";
    const target = nameOf(p.action.targetId);
    return `${actor} ${claim}${action}${target ? ` → ${target}` : ""}`;
  })();

  /** Counts a claimed role in the match stats, and starts tracking the bluff when the player does not hold it. */
  const trackClaim = (role: RoleId) => {
    const delta = matchDeltaRef.current;
    delta.roleClaims[role] = (delta.roleClaims[role] ?? 0) + 1;
    if (hand?.influence.some((c) => !c.faceUp && c.role === role)) return;
    delta.bluffsAttempted += 1;
    activeBluffRef.current = true;
  };
  /** Online moves go to the room; solo moves run on the local engine, with an optional sound. */
  const play = (type: string, payload: Record<string, unknown>, solo: (g: GameState) => void, cue: CueKind | null = null) => {
    if (roomId) sendRoom(type, payload);
    else runSoloStep(solo, cue);
  };

  return (
    <main id="main-content" className={`page-shell game-shell${!isWinner ? " game-shell--mobile-hud" : ""}`} tabIndex={-1}>
      <h1 className="visually-hidden">{isWinner ? endHeading : t("statusPlaying")}</h1>
      <GameToast />
      <GameSpectatorBanner />
      <GameWinnerBanner game={game} winnerPlayer={winnerPlayer} iWon={iWon} endHeading={endHeading} />
      <GameAfkBanner />

      <div className="game-layout game-layout--single">
        <section className="main-column">
          {roomId && !isSpectator && (
            <MediaStrip
              players={game.players}
              myId={myId}
              lang={lang}
              livekitEnabled={livekitEnabled}
              media={media}
              onToggleCamera={() => void handleToggleCamera()}
              onToggleMic={() => void handleToggleMic()}
            />
          )}

          <GameTable
            game={game}
            hand={hand}
            waitingPlayerId={waitingPlayerId}
            waitingPhaseLabel={waitingPhaseLabel}
            afkIdSet={new Set(afkIds)}
            activeFactionCount={activeFactionCount}
            activeActionObj={activeActionObj}
            activeActionTargetsRival={activeActionTargetsRival}
            tableTurnText={tableTurnTextWithNext}
            liveMoveText={liveMoveText}
          />

          <GameDock game={game} hand={hand} handCoins={handCoins} waitText={waitText} unopenedSlotSet={new Set(unopenedSlots)} waitingPhaseLabel={waitingPhaseLabel} />
        </section>
      </div>

      {roomId && <RoomUtilities />}

      {showTurnModal && (
        <TurnModal
          game={game}
          viewerId={myId}
          lang={lang}
          reduceMotion={reduceMotion}
          selectedAction={selectedAction}
          selectedTarget={selectedTarget}
          onSelectAction={(id) => { setSelectedAction(id); setSelectedTarget(""); }}
          onSelectTarget={(id) => { setSelectedTarget(id); }}
          onDeclare={(id, targetId) => {
            if (id === "coup") matchDeltaRef.current.coupsLaunched += 1;
            const role = id === "exchange" && game.reformation ? "inquisitor" : ACTIONS.find((a) => a.id === id)?.role;
            if (role) trackClaim(role);
            setSelectedTarget("");
            play("action", { action: { id, targetId } }, (g) => submitAction(g, LOCAL_ID, { id, targetId }));
          }}
          onBlock={(choice, claimed) => {
            const role = claimed ?? null;
            if (choice === "block" && role) {
              matchDeltaRef.current.blocksMade += 1;
              trackClaim(role);
            }
            play("block", { choice, role }, (g) => respondBlock(g, LOCAL_ID, choice, role));
          }}
          onChallenge={(decision) => {
            if (decision === "challenge") {
              matchDeltaRef.current.challengesMade += 1;
              activeChallengeRef.current = true;
            }
            play("challenge", { decision }, (g) => respondChallenge(g, LOCAL_ID, decision));
          }}
          onChooseFaction={(faction) => {
            play("choose-faction", { faction }, (g) => chooseStartingFaction(g, LOCAL_ID, faction));
          }}
          onEmbezzleResponse={(decision) => {
            const cue = decision === "show" ? "reveal" : null;
            play("embezzle-response", { decision }, (g) => respondEmbezzle(g, LOCAL_ID, decision), cue);
          }}
          onProve={(decision, slot) => {
            const slotIndex = slot ?? null;
            play("prove", { decision, slotIndex }, (g) => answerChallenge(g, LOCAL_ID, decision, slotIndex), "reveal");
          }}
          onLoseInfluence={(slotIndex) => {
            play("lose", { slotIndex }, (g) => chooseInfluence(g, LOCAL_ID, slotIndex), "reveal");
          }}
          onExchange={(selection) => {
            play("exchange", { selection }, (g) => completeExchange(g, LOCAL_ID, selection));
          }}
          onExamineSelect={(slotIndex) => {
            play("examine-select", { slotIndex }, (g) => chooseExamineCard(g, LOCAL_ID, slotIndex), "reveal");
          }}
          onExamine={(decision) => {
            play("examine", { decision }, (g) => completeExamine(g, LOCAL_ID, decision));
          }}
          onMinimize={() => setTurnModalHidden(true)}
          onInspectRole={(role) => handleInspectRole(role)}
          turnDeadline={roomId && !isWinner ? turnDeadline : null}
          muted={muted}
        />
      )}

      {needsMyInput && turnModalHidden && !dealActive && !isWinner && (
        <div className="turn-reopen-fab">
          <button type="button" className="button button--primary" onClick={() => setTurnModalHidden(false)}>
            <span>{isMyAction ? t("openTurnModal") : t("openDecisionModal")}</span>
            {roomId && <TurnTimerBadge deadline={turnDeadline} />}
            <ArrowRight size={15} />
          </button>
        </div>
      )}

      {replacementDraw && !dealActive && !isWinner && (
        <ReplacementDrawModal
          key={replacementDraw.id}
          draw={replacementDraw}
          muted={muted}
          reduceMotion={reduceMotion}
          onReveal={(slotIndex) => setUnopenedSlots((cur) => cur.filter((i) => i !== slotIndex))}
          onKeep={() => setReplacementDraw(null)}
        />
      )}

      {dealActive && (
        <ModalDialog className="deal-dialog" label={m["app.deal_dialog_label"]()}>
          <DealOverlay
            game={game}
            viewerId={myId}
            lang={lang}
            muted={muted}
            reduceMotion={reduceMotion}
            shuffleOff={shuffleSetting === "off"}
            onDone={() => setDealActive(false)}
          />
        </ModalDialog>
      )}
    </main>
  );
}

interface GameTableProps {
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

function GameTable(props: GameTableProps) {
  const { game, tableTurnText, liveMoveText } = props;
  const { lang, reduceMotion, roomId, myId, turnDeadline, isWinner, chronicleItems } = useAppView();
  return (
    <section className="table-board" data-mood={scoreMood(game, myId)}>
      <div className="table-board__rim">
        <div className="table-board__header">
          <span className="table-board__turn">
            <Crown size={14} /> {tableTurnText}
            <TurnTimerBadge deadline={roomId && !isWinner ? turnDeadline : null} />
          </span>
          {game.reformation && <TreasuryReserveCard coins={game.treasuryReserve} lang={lang} reduceMotion={reduceMotion} />}
        </div>
        <SeatGrid {...props} />
        <div className="table-live-banner" aria-live="polite">
          <span className="table-live-banner__dot" aria-hidden="true" />
          <span className="table-live-banner__art" aria-hidden="true">
            {game.pending && !game.pending.blockerId && !isWinner
              ? actionArt(game, game.pending.action.id)
              : <ChronicleBadge kind={isWinner ? "win" : game.pending ? "block" : chronicleItems[0]?.kind ?? "info"} line={chronicleItems[0]?.line ?? ""} />}
          </span>
          {/* Phones put the claim and the action on their own lines instead of the separator. */}
          <span className="table-live-banner__text">
            {liveMoveText.split(" · ").map((part, index) => (
              <Fragment key={index}>
                {index > 0 && <i> · </i>}
                <span>{highlightLogText(part, game.players)}</span>
              </Fragment>
            ))}
          </span>
        </div>
        <TableControls />
      </div>
    </section>
  );
}

interface GameDockProps {
  game: GameView;
  hand: Player | undefined;
  handCoins: number;
  waitText: string;
  unopenedSlotSet: Set<number>;
  waitingPhaseLabel: string;
}

function GameDock({ game, hand, handCoins, waitText, unopenedSlotSet, waitingPhaseLabel }: GameDockProps) {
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

function TableControls() {
  return (
    <div className="table-controls-row">
      <ReactionBar />
      <QuickToggles />
    </div>
  );
}

function ReactionBar() {
  const { sendReaction } = useAppView();
  return (
    <div className="reaction-bar" role="group" aria-label={m["app.send_reaction"]()}>
      {REACTION_EMOJIS.map((emoji) => (
        <button
          key={emoji}
          type="button"
          className="reaction-btn"
          onClick={() => sendReaction(emoji)}
        >
          {emoji}
        </button>
      ))}
    </div>
  );
}

function QuickToggles() {
  const { isSpectator, isWinner, roomId } = useAppView();
  if (isSpectator || isWinner) return null;
  return (
    <div className="quick-toggles">
      <AutoPassToggle />
      {!roomId && <SoloSpeedToggle />}
    </div>
  );
}

function AutoPassToggle() {
  const { autoPassChallenge, setAutoPassChallenge } = useAppView();
  return (
    <button
      type="button"
      className={"quick-toggle-pill" + (autoPassChallenge ? " is-active" : "")}
      aria-pressed={autoPassChallenge}
      onClick={() => setAutoPassChallenge((value) => !value)}
      title={m["app.auto_pass_title"]()}
    >
      {autoPassChallenge ? m["app.auto_pass_on"]() : m["app.auto_pass_off"]()}
    </button>
  );
}

function SoloSpeedToggle() {
  const { soloFastBots, setSoloFastBots } = useAppView();
  return (
    <button
      type="button"
      className={"quick-toggle-pill" + (soloFastBots ? " is-active" : "")}
      aria-pressed={soloFastBots}
      onClick={() => setSoloFastBots((value) => !value)}
      title={m["app.fast_bots_title"]()}
    >
      <FastForward size={12} /> {soloFastBots ? m["app.fast_bots_on"]() : m["app.fast_bots_off"]()}
    </button>
  );
}

function SeatGrid(props: GameTableProps) {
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

interface PlayerHandPanelProps {
  hand: Player | undefined;
  handCoins: number;
  unopenedSlotSet: Set<number>;
}
function PlayerHandPanel({ hand, handCoins, unopenedSlotSet }: PlayerHandPanelProps) {
  const { lang, muted, reduceMotion, setUnopenedSlots, t, handleInspectRole, isWinner } = useAppView();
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
      <div className="hand-cards">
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

function GameToast() {
  const { toast } = useAppView();
  return toast && <p className={toast.isError ? "inline-error" : "inline-notice"}>{toast.text}</p>;
}

function GameSpectatorBanner() {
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
function GameWinnerBanner({ game, winnerPlayer, iWon, endHeading }: GameWinnerBannerProps) {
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

function GameAfkBanner() {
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
