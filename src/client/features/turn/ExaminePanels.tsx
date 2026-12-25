import { ROLES } from "../../../shared/engine";
import { m } from "../../../paraglide/messages";
import { PlayerName, RolePortrait, VerdictActions, VerdictPanel } from "./verdict";
import type { TurnResponsePanelProps } from "./turnModel";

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
