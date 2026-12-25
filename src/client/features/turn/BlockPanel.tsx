import { ACTIONS, ROLES, type GameView } from "../../../shared/engine";
import { m } from "../../../paraglide/messages";
import {
  type Answer,
  LossCrest,
  type Outcome,
  PlayerName,
  RolePortrait,
  VerdictActions,
  VerdictOutcomes,
  VerdictPanel,
  emblem,
  youLose,
} from "./verdict";
import { type TurnResponsePanelProps, threatTitle } from "./turnModel";
import { actionArt } from "./actionArt";

/** What allowing the action costs the viewer. */
function allowResult(actionId: string, name: string, stolen: number): Pick<Outcome, "result" | "tone"> {
  if (actionId === "foreignAid") return { result: m["turn.they_gain_two"]({ name }) };
  if (actionId === "assassinate") return { result: youLose(1), tone: "loss" };
  return stolen > 0 ? { result: m["turn.you_lose_coins"]({ count: stolen }), tone: "loss" } : { result: m["turn.no_coins_to_lose"]() };
}

function blockCopy(game: GameView, viewerId: string) {
  const actionId = game.pending?.action.id ?? "";
  const playerOf = (id?: string) => game.players.find((player) => player.id === id);
  const name = playerOf(game.pending?.actorId)?.name ?? "";
  const stolen = Math.min(2, playerOf(viewerId)?.coins ?? 0);
  const copy = actionId === "assassinate"
    ? { phrase: m["turn.block_assassinate"](), caught: m["turn.block_caught_assassinate"](), allowed: m["turn.block_allow_assassinate"]() }
    : actionId === "steal"
      ? { phrase: m["turn.block_steal"](), caught: m["turn.block_caught"](), allowed: m["turn.block_allow_steal"]({ name, count: stolen }) }
      : { phrase: m["turn.block_foreign_aid"](), caught: m["turn.block_caught"](), allowed: m["turn.block_allow_foreign_aid"]({ name }) };
  return { ...copy, allow: allowResult(actionId, name, stolen) };
}

export function BlockResponsePanel({ game, viewerId, hiddenCards, t, onBlock }: TurnResponsePanelProps) {
  const pending = game.pending;
  if (game.phase !== "block" || !pending) return null;
  const { phrase, caught, allowed, allow } = blockCopy(game, viewerId);
  // A caught Contessa bluff costs a card, and the Assassination then takes another.
  const caughtLoss = pending.action.id === "assassinate" ? Math.min(2, hiddenCards.length) : 1;
  const claims = pending.blockRoles.map((role) => ({ role, held: hiddenCards.some((card) => card.role === role) }));
  const real = claims.filter((claim) => claim.held);
  const bluffs = claims.filter((claim) => !claim.held);
  const blockLabel = (group: typeof claims) => m["turn.block_with"]({ role: group.map(({ role }) => ROLES[role].name).join(" / ") });
  const threat = threatTitle(game, viewerId);
  const claimedRole = ACTIONS.find((action) => action.id === pending.action.id)?.role;
  const allowOutcome: Outcome = {
    label: t("allow"),
    art: actionArt(game, pending.action.id),
    detail: allowed,
    ...allow,
  };
  return (
    <VerdictPanel game={game} playerId={pending.actorId} title={t("blockOptions")} threat={threat}
      line={<><PlayerName game={game} id={pending.actorId} /> {threat && claimedRole
        ? <>{m["turn.challenge_claims"]()} <span className="log-role">{ROLES[claimedRole].name}</span></>
        : <>{m["turn.block_trying_to"]()} <strong className="log-action">{phrase}</strong></>}</>}>
      <div className="verdict-layout">
        <div className="verdict-hand">
          {claims.map(({ role, held }) => <RolePortrait key={role} role={role} held={held} />)}
        </div>
        <VerdictOutcomes rows={[
          allowOutcome,
          ...(real.length > 0 ? [{ label: blockLabel(real), art: emblem("proof"), result: m["turn.block_real_result"](), detail: m["turn.block_proven"](), tone: "win" } satisfies Outcome] : []),
          ...(bluffs.length > 0 ? [{ label: blockLabel(bluffs), art: <LossCrest game={game} id={viewerId} />, result: caughtLoss > 1 ? m["turn.block_bluff_result_two"]() : m["turn.block_bluff_result"](), detail: caught, tone: "loss" } satisfies Outcome] : []),
        ]} />
      </div>
      <VerdictActions answers={[
        { icon: "quiet", label: t("allow"), tone: "quiet", onClick: () => onBlock("allow") },
        ...claims.map(({ role, held }): Answer => ({
          id: role, icon: "block", label: m["turn.block_with"]({ role: ROLES[role].name }), tone: held ? "primary" : "secondary", onClick: () => onBlock("block", role),
        })),
      ]} />
    </VerdictPanel>
  );
}
