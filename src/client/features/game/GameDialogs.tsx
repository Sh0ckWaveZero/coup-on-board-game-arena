import { m } from "../../../paraglide/messages";
import { ArrowRight } from "lucide-react";
import {
  ACTIONS,
  answerChallenge,
  chooseInfluence,
  chooseExamineCard,
  chooseStartingFaction,
  completeExamine,
  completeExchange,
  respondBlock,
  respondChallenge,
  respondEmbezzle,
  submitAction,
  type GameState,
  type GameView,
  type RoleId,
} from "../../../shared/engine";
import { useAppView } from "../../app/appView";
import { LOCAL_ID } from "../../app/model";
import type { CueKind } from "../../audio/audio";
import { ModalDialog } from "../../components/ModalDialog";
import { DealOverlay } from "../deal/DealOverlay";
import { ReplacementDrawModal } from "../deal/ReplacementDrawModal";
import { TurnModal } from "../turn/TurnModal";
import { TurnTimerBadge } from "./TurnCountdown";

/** Everything that can cover the table: the turn dialog or its reopen button, a replacement card, and the deal. */
export function GameDialogs({ game }: { game: GameView }) {
  const {
    lang, muted, reduceMotion, shuffleSetting, myId, turnModalHidden, dealActive, setDealActive, setUnopenedSlots,
    replacementDraw, setReplacementDraw, isWinner, needsMyInput, showTurnModal,
  } = useAppView();
  return (
    <>
      {showTurnModal && <TurnDialog game={game} />}

      {needsMyInput && turnModalHidden && !dealActive && !isWinner && <TurnReopenButton />}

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
    </>
  );
}

function TurnReopenButton() {
  const { setTurnModalHidden, isMyAction, roomId, turnDeadline, t } = useAppView();
  return (
    <div className="turn-reopen-fab">
      <button type="button" className="button button--primary" onClick={() => setTurnModalHidden(false)}>
        <span>{isMyAction ? t("openTurnModal") : t("openDecisionModal")}</span>
        {roomId && <TurnTimerBadge deadline={turnDeadline} />}
        <ArrowRight size={15} />
      </button>
    </div>
  );
}

function TurnDialog({ game }: { game: GameView }) {
  const {
    lang, muted, reduceMotion, roomId, myId, turnDeadline, selectedAction, setSelectedAction, selectedTarget,
    setSelectedTarget, setTurnModalHidden, matchDeltaRef, activeBluffRef, activeChallengeRef, handleInspectRole,
    runSoloStep, sendRoom, isWinner,
  } = useAppView();
  const hand = game.players.find((p) => p.id === myId);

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
  );
}
