import { m } from "../../../paraglide/messages";
import { ArrowRight } from "lucide-react";
import {
  ACTIONS,
  ROLES,
  answerChallenge,
  chooseInfluence,
  chooseExamineCard,
  chooseStartingFaction,
  completeExamine,
  completeExchange,
  formatLog,
  respondBlock,
  respondChallenge,
  respondEmbezzle,
  submitAction,
  type GameState,
  type GameView,
  type RoleId,
} from "../../../shared/engine";
import type { CueKind } from "../../audio/audio";
import { DealOverlay } from "../deal/DealOverlay";
import { MediaStrip } from "../media/MediaStrip";
import { ModalDialog } from "../../components/ModalDialog";
import { TurnTimerBadge } from "./TurnCountdown";
import { TurnModal } from "../turn/TurnModal";
import { useAppView, LOCAL_ID } from "../../app/appView";
import { RoomUtilities } from "../lobby/RoomUtilities";
import { ReplacementDrawModal } from "../deal/ReplacementDrawModal";
import { GameAfkBanner, GameSpectatorBanner, GameToast, GameWinnerBanner } from "./GameBanners";
import { GameDock } from "./GameDock";
import { GameTable } from "./GameTable";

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
