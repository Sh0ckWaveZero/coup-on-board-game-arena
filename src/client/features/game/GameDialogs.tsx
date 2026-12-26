import { m } from "../../../paraglide/messages";
import { ArrowRight } from "lucide-react";
import type { GameView } from "../../../shared/engine";
import { useAppView } from "../../app/appView";
import { ModalDialog } from "../../components/ModalDialog";
import { DealOverlay } from "../deal/DealOverlay";
import { ReplacementDrawModal } from "../deal/ReplacementDrawModal";
import { TurnModal } from "../turn/TurnModal";
import { TurnTimerBadge } from "./TurnCountdown";
import { useFlair } from "../profile/useFlair";
import { useTurnActions } from "./useTurnActions";

/** Everything that can cover the table: the turn dialog, a replacement card, and the deal. */
export function GameDialogs({ game }: { game: GameView }) {
  const {
    lang, muted, reduceMotion, shuffleSetting, myId, dealActive, setDealActive, setUnopenedSlots,
    replacementDraw, setReplacementDraw, isWinner, showTurnModal,
  } = useAppView();
  const flairOf = useFlair();
  return (
    <>
      {showTurnModal && <TurnDialog game={game} />}

      {replacementDraw && !dealActive && !isWinner && (
        <ReplacementDrawModal
          key={replacementDraw.id}
          draw={replacementDraw}
          flair={flairOf(myId)}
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

export function TurnReopenButton() {
  const { needsMyInput, turnModalHidden, dealActive, isWinner, setTurnModalHidden, isMyAction, roomId, turnDeadline, t } = useAppView();
  if (!needsMyInput || !turnModalHidden || dealActive || isWinner) return null;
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
