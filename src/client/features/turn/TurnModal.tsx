import { useEffect, useMemo, useRef, useState } from "react";
import type { ActionId, ExchangeSelection, FactionId, GameView, Lang, RoleId } from "../../../shared/engine";
import { ModalDialog } from "../../components/ModalDialog";
import { ActionPanel } from "./ActionPanel";
import { BlockResponsePanel } from "./BlockPanel";
import { ChallengeResponsePanel } from "./ChallengePanel";
import { DetailsContext } from "./verdict";
import { EmbezzleResponsePanel, ProveResponsePanel } from "./ProofPanels";
import { ExamineResponsePanel, ExamineSelectResponsePanel } from "./ExaminePanels";
import { ExchangeResponsePanel } from "./ExchangePanel";
import { FactionChoice } from "./FactionChoice";
import { LoseInfluenceResponsePanel } from "./LossPanel";
import { TargetPanel } from "./TargetPanel";
import { TurnHeader } from "./TurnHeader";
import { type TurnResponsePanelProps, useTurnModel } from "./turnModel";

function TurnResponsePanel(props: TurnResponsePanelProps) {
  return (
    <div className="response-host response-host--modal">
      <BlockResponsePanel {...props} />
      <ChallengeResponsePanel {...props} />
      <EmbezzleResponsePanel {...props} />
      <ProveResponsePanel {...props} />
      <LoseInfluenceResponsePanel {...props} />
      <ExamineSelectResponsePanel {...props} />
      <ExamineResponsePanel {...props} />
      <ExchangeResponsePanel {...props} />
    </div>
  );
}

export function TurnModal({
  game,
  viewerId,
  lang,
  reduceMotion,
  selectedAction,
  selectedTarget,
  onSelectAction,
  onSelectTarget,
  onDeclare,
  onBlock,
  onChallenge,
  onEmbezzleResponse,
  onChooseFaction,
  onProve,
  onLoseInfluence,
  onExchange,
  onExamineSelect,
  onExamine,
  onMinimize,
  onInspectRole,
  turnDeadline = null,
  muted = false,
}: {
  game: GameView;
  viewerId: string;
  lang: Lang;
  reduceMotion: boolean;
  selectedAction: ActionId;
  selectedTarget: string;
  onSelectAction: (id: ActionId) => void;
  onSelectTarget: (id: string) => void;
  onDeclare: (actionId: ActionId, targetId?: string) => void;
  onBlock: (choice: "block" | "allow", role?: RoleId) => void;
  onChallenge: (decision: "challenge" | "pass") => void;
  onEmbezzleResponse: (decision: "concede" | "show") => void;
  onChooseFaction: (faction: FactionId) => void;
  onProve: (decision: "prove" | "decline", slotIndex?: number) => void;
  onLoseInfluence: (slotIndex: number) => void;
  onExchange: (selection: ExchangeSelection | null) => void;
  onExamineSelect: (slotIndex: number) => void;
  onExamine: (decision: "forceSwap" | "keep") => void;
  onMinimize: () => void;
  onInspectRole: (role: RoleId) => void;
  turnDeadline?: number | null;
  muted?: boolean;
}) {
  const {
    keptPoolIndices, setKeptPoolIndices, hasDrawnExchange, setHasDrawnExchange, revealedDraws, setRevealedDraws,
    t, hand, handCoins, isMyAction, forced, availableActions, getActionCost, isActionUnavailable,
    effectiveAction, targetNeeded, rivals, validTarget, threat, isAssassinateThreat, isCoupThreat, threatClass,
    hiddenCards, blockRoles,
  } = useTurnModel({ game, viewerId, lang, selectedAction, selectedTarget, muted });

  const [targetStep, setTargetStep] = useState(Boolean(selectedTarget));
  const [detailsOpen, setDetailsOpen] = useState(() => localStorage.getItem("court-details") === "true");
  const details = useMemo(() => ({
    open: detailsOpen,
    toggle: () => {
      localStorage.setItem("court-details", String(!detailsOpen));
      setDetailsOpen(!detailsOpen);
    },
  }), [detailsOpen]);
  const picking = isMyAction && targetNeeded && targetStep;
  const body = useRef<HTMLDivElement>(null);
  const previousStep = useRef(picking);
  useEffect(() => {
    if (previousStep.current === picking) return;
    previousStep.current = picking;
    const panel = body.current;
    if (!panel) return;
    panel.scrollTop = 0;
    panel.querySelector<HTMLElement>(picking ? ".target-picker__nav button" : ".action-card.is-selected")?.focus();
  }, [picking]);

  function backToActions() {
    onSelectTarget("");
    setTargetStep(false);
  }

  return (
    <ModalDialog
      className={`turn-modal is-entering ${threatClass}`}
      label={picking ? t("target") : isMyAction ? t("chooseAction") : t("yourTurn")}
      backdrop={isAssassinateThreat || isCoupThreat ? "danger" : "default"}
      onDismiss={picking ? backToActions : undefined}
    >
        <TurnHeader
          game={game}
          hand={hand}
          handCoins={handCoins}
          isMyAction={isMyAction}
          effectiveAction={effectiveAction}
          blockRoles={blockRoles}
          t={t}
          turnDeadline={turnDeadline}
          onMinimize={onMinimize}
          onInspectRole={onInspectRole}
          isAssassinateThreat={isAssassinateThreat}
          threat={threat}
        />

        <DetailsContext value={details}>
        <div className="turn-modal__body" ref={body}>
          {game.phase === "chooseFaction" && game.currentResponderId === viewerId ? (
            <FactionChoice lang={lang} reduceMotion={reduceMotion} onChooseFaction={onChooseFaction} />
          ) : picking ? (
            <TargetPanel game={game} lang={lang} effectiveAction={effectiveAction} rivals={rivals}
              validTarget={validTarget} t={t} onBack={backToActions}
              onSelectTarget={onSelectTarget} onDeclare={onDeclare} />
          ) : isMyAction ? (
            <ActionPanel
              game={game}
              lang={lang}
              forced={forced}
              handCoins={handCoins}
              availableActions={availableActions}
              effectiveAction={effectiveAction}
              t={t}
              getActionCost={getActionCost}
              isActionUnavailable={isActionUnavailable}
              targetNeeded={targetNeeded}
              hiddenCards={hiddenCards}
              onSelectAction={onSelectAction}
              onOpenTargets={(id) => {
                onSelectAction(id);
                setTargetStep(true);
              }}
              onDeclare={onDeclare}
            />
          ) : (
            <TurnResponsePanel
              game={game}
              onInspectRole={onInspectRole}
              viewerId={viewerId}
              lang={lang}
              reduceMotion={reduceMotion}
              muted={muted}
              hiddenCards={hiddenCards}
              t={t}
              onBlock={onBlock}
              onChallenge={onChallenge}
              onEmbezzleResponse={onEmbezzleResponse}
              onProve={onProve}
              onLoseInfluence={onLoseInfluence}
              onExchange={onExchange}
              onExamineSelect={onExamineSelect}
              onExamine={onExamine}
              keptPoolIndices={keptPoolIndices}
              setKeptPoolIndices={setKeptPoolIndices}
              hasDrawnExchange={hasDrawnExchange}
              setHasDrawnExchange={setHasDrawnExchange}
              revealedDraws={revealedDraws}
              setRevealedDraws={setRevealedDraws}
            />
          )}
        </div>
        </DetailsContext>
    </ModalDialog>
  );
}
