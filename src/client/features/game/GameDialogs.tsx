import { m } from "../../../paraglide/messages";
import { ArrowRight } from "lucide-react";
import type { GameView } from "../../../shared/engine";
import { useAppView } from "../../app/appView";
import { ModalDialog } from "../../components/ModalDialog";
import { DealOverlay } from "../deal/DealOverlay";
import { ReplacementDrawModal } from "../deal/ReplacementDrawModal";
import { TurnModal } from "../turn/TurnModal";
import { TurnTimerBadge } from "./TurnCountdown";
import { useTurnActions } from "./useTurnActions";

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
    setSelectedTarget, setTurnModalHidden, handleInspectRole, isWinner,
  } = useAppView();
  const actions = useTurnActions(game);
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
      {...actions}
      onMinimize={() => setTurnModalHidden(true)}
      onInspectRole={(role) => handleInspectRole(role)}
      turnDeadline={roomId && !isWinner ? turnDeadline : null}
      muted={muted}
    />
  );
}
