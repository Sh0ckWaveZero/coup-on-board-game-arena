import { ROLES } from "../../../shared/engine";
import { m } from "../../../paraglide/messages";
import { CardChoices, PlayerName, RolePortrait, VerdictActions, VerdictPanel } from "./verdict";
import { type TurnResponsePanelProps, threatTitle } from "./turnModel";

export function ExamineSelectResponsePanel({ game, viewerId, lang, reduceMotion, hiddenCards, onExamineSelect, onInspectRole }: TurnResponsePanelProps) {
  const pending = game.pending;
  if (game.phase !== "examineSelect" || pending?.examine?.targetId !== viewerId) return null;
  return (
    <VerdictPanel game={game} playerId={pending.actorId} title={m["turn.examine_select_kicker"]()} threat={threatTitle(game, viewerId)} detail={m["turn.examine_select_hint"]()}
      line={<><PlayerName game={game} id={pending.actorId} /> {m["turn.examine_select_title"]()}</>}>
      <CardChoices cards={hiddenCards} lang={lang} reduceMotion={reduceMotion} tone="primary"
        label={(role) => m["turn.examine_select_show"]({ role })} onChoose={onExamineSelect} onInspectRole={onInspectRole} />
    </VerdictPanel>
  );
}

export function ExamineResponsePanel({ game, onExamine }: TurnResponsePanelProps) {
  const examine = game.pending?.examine;
  if (game.phase !== "examine" || !examine?.role) return null;

  const name = game.players.find((player) => player.id === examine.targetId)?.name ?? "";
  return (
    <VerdictPanel game={game} playerId={examine.targetId} role={examine.role} title={m["turn.examine_kicker"]()} detail={m["turn.examine_detail"]({ name })}
      line={<><PlayerName game={game} id={examine.targetId} /> {m["turn.examine_title"]({ role: ROLES[examine.role].name })}</>}>
      <div className="verdict-layout">
        <RolePortrait role={examine.role} />
      </div>
      <VerdictActions answers={[
        { icon: "quiet", label: m["turn.examine_keep"](), tone: "quiet", onClick: () => onExamine("keep") },
        { icon: "choose", label: m["turn.examine_force_swap"](), tone: "primary", onClick: () => onExamine("forceSwap") },
      ]} />
    </VerdictPanel>
  );
}
