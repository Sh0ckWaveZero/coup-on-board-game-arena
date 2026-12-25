import { ROLES } from "../../../shared/engine";
import { m } from "../../../paraglide/messages";
import {
  type Answer,
  ClaimStatusLockup,
  LossCrest,
  type Outcome,
  PlayerName,
  RolePortrait,
  VerdictActions,
  VerdictOutcomes,
  VerdictPanel,
  youLose,
} from "./verdict";
import type { TurnResponsePanelProps } from "./turnModel";

export function EmbezzleResponsePanel({ game, viewerId, hiddenCards, onEmbezzleResponse }: TurnResponsePanelProps) {
  const challenge = game.currentChallenge;
  if (game.phase !== "embezzleResponse" || challenge?.context !== "embezzle" || challenge.claimantId !== viewerId) return null;

  const name = game.players.find((player) => player.id === challenge.challengerId)?.name ?? "";
  return (
    <VerdictPanel game={game} playerId={challenge.challengerId} title={m["turn.embezzle_kicker"]()}
      line={<><PlayerName game={game} id={challenge.challengerId} /> {m["turn.embezzle_challenged"]()}</>}>
      <div className="claim-status-result">
        <ClaimStatusLockup held roleName={m["turn.challenge_no_duke"]()} labelOverride={m["turn.claim_true"]()} result />
      </div>
      <div className="verdict-layout">
        <div className="verdict-hand">
          {hiddenCards.map((card) => <RolePortrait key={card.index} role={card.role} />)}
        </div>
        <VerdictOutcomes rows={[
          { label: m["turn.embezzle_concede"](), art: <LossCrest game={game} id={viewerId} />, result: youLose(1), detail: m["turn.embezzle_concede_result"](), tone: "loss" },
          { label: m["turn.embezzle_show"](), art: <LossCrest game={game} id={challenge.challengerId} />, result: m["turn.they_lose_one"]({ name }), detail: `${m["turn.embezzle_show_result"]({ name, count: game.treasuryReserve })} ${m["turn.embezzle_redraw"]()}`, tone: "win" },
        ]} />
      </div>
      <VerdictActions answers={[
        { icon: "quiet", label: m["turn.embezzle_concede"](), tone: "quiet", onClick: () => onEmbezzleResponse("concede") },
        { icon: "proof", label: m["turn.embezzle_show"](), tone: "primary", onClick: () => onEmbezzleResponse("show") },
      ]} />
    </VerdictPanel>
  );
}

export function ProveResponsePanel({ game, viewerId, hiddenCards, t, onProve }: TurnResponsePanelProps) {
  const challenge = game.currentChallenge;
  if (game.phase !== "prove" || !challenge) return null;

  const { role, challengerId } = challenge;
  const challengerName = game.players.find((player) => player.id === challengerId)?.name ?? "";
  const matching = hiddenCards.filter((card) => card.role === role);
  const name = ROLES[role].name;
  const failedContessa = challenge.context === "block" && game.pending?.action.id === "assassinate";

  return (
    <VerdictPanel game={game} playerId={challengerId} role={role} title={t("revealProofTitle")}
      line={<><PlayerName game={game} id={challengerId} /> {m["turn.proof_challenge"]({ role: name })}</>}>
      <div className="verdict-layout">
        <RolePortrait role={role} held={matching.length > 0} />
        <VerdictOutcomes rows={[
          { label: t("decline"), art: <LossCrest game={game} id={viewerId} />, result: youLose(failedContessa ? hiddenCards.length : 1), detail: failedContessa ? m["turn.proof_decline_assassinate"]() : m["turn.proof_decline"](), tone: "loss" },
          ...(matching.length > 0 ? [{ label: m["turn.proof_show"]({ role: name }), art: <LossCrest game={game} id={challengerId} />, result: m["turn.they_lose_one"]({ name: challengerName }), detail: `${m["turn.proof_loss"]({ name: challengerName })} ${m["turn.proof_draw"]()}`, tone: "win" } satisfies Outcome] : []),
        ]} />
      </div>
      <VerdictActions answers={[
        { icon: "quiet", label: t("decline"), tone: "quiet", onClick: () => onProve("decline") },
        ...matching.map((card): Answer => ({
          id: `proof-${card.index}`,
          icon: "proof",
          label: `${m["turn.proof_show"]({ role: name })}${matching.length > 1 ? ` · ${m["turn.proof_slot"]({ slot: card.index + 1 })}` : ""}`,
          tone: "primary",
          onClick: () => onProve("prove", card.index),
        })),
      ]} />
    </VerdictPanel>
  );
}
