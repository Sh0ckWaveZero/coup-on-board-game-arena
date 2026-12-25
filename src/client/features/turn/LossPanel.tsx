import { ROLES, type GameView, type RoleId } from "../../../shared/engine";
import { m } from "../../../paraglide/messages";
import { CardChoices, ClaimStatusLockup, VerdictPanel } from "./verdict";
import type { TurnResponsePanelProps } from "./turnModel";

/** Who cost the viewer this card. Losing to one's own Embezzle claim has no culprit the view still names. */
function lossCulprit(game: GameView): string | null {
  const loss = game.loss;
  if (loss?.reason) return loss.actorId;
  if (loss?.outcome === "claimantLost") return loss.challengerId ?? null;
  if (loss?.outcome !== "challengerLost") return null;
  return (loss.context === "block" ? game.pending?.blockerId : loss.actorId) ?? null;
}

type Loss = NonNullable<GameView["loss"]>;

/** Whether the claim this loss settled was true. Null when no claim was involved. */
function claimWasTrue({ outcome }: Loss): boolean | null {
  if (!outcome) return null;
  return outcome === "challengerLost" || outcome === "embezzleConceded";
}

function lossTitle(game: GameView, caughtRole: RoleId | undefined): string {
  const loss = game.loss;
  const nameOf = (id?: string) => game.players.find((player) => player.id === id)?.name ?? m["turn.rival"]();
  if (loss?.reason === "coup") return m["turn.loss_coup"]({ name: nameOf(loss.actorId) });
  if (loss?.reason === "assassinate") return m["turn.loss_assassinate"]({ name: nameOf(loss.actorId) });
  switch (loss?.outcome) {
    case "embezzleHasDuke": return m["turn.loss_embezzle_has_duke"]();
    case "embezzleConceded": return m["turn.loss_embezzle_conceded"]();
    case "challengerLost": return loss.context === "embezzle" ? m["turn.loss_embezzle_challenger_lost"]() : m["turn.loss_challenger_lost"]();
    case "claimantLost": return caughtRole
      ? m["turn.loss_caught"]({ name: nameOf(loss.challengerId), role: ROLES[caughtRole].name })
      : m["turn.loss_claimant_lost"]();
    default: return m["turn.loss_default"]();
  }
}

function ClaimResult({ loss }: { loss: Loss }) {
  const held = claimWasTrue(loss);
  if (held === null) return null;
  const embezzle = loss.context === "embezzle";
  return (
    <div className="claim-status-result">
      <ClaimStatusLockup
        held={held}
        roleName={embezzle ? m["turn.challenge_no_duke"]() : loss.role ? ROLES[loss.role].name : ""}
        labelOverride={embezzle ? held ? m["turn.claim_true"]() : m["turn.claim_bluff"]() : undefined}
        result
      />
    </div>
  );
}

export function LoseInfluenceResponsePanel({ game, viewerId, lang, reduceMotion, hiddenCards, onLoseInfluence, onInspectRole }: TurnResponsePanelProps) {
  if (game.phase !== "loseInfluence") return null;

  const loss = game.loss;
  const caught = loss?.outcome === "claimantLost";
  const caughtRole = caught && !hiddenCards.some((card) => card.role === loss.role) ? loss.role : undefined;
  const lastCard = hiddenCards.length === 1;
  const assassinationContinues = caught && loss.context === "block" && game.pending?.action.id === "assassinate";

  return (
    <VerdictPanel game={game} playerId={lossCulprit(game) ?? viewerId} title={lossTitle(game, caughtRole)} line={lastCard ? m["turn.loss_last"]() : m["turn.loss_sub"]()}
      detail={lastCard ? m["turn.loss_eliminated"]() : m["turn.loss_detail"]()}>
      {loss && <ClaimResult loss={loss} />}
      <CardChoices cards={hiddenCards} lang={lang} reduceMotion={reduceMotion} tone="danger"
        label={(role) => m["turn.loss_discard"]({ role })} onChoose={onLoseInfluence} onInspectRole={onInspectRole} />
      {assassinationContinues && !lastCard && <p className="verdict-note is-loss">{m["turn.loss_assassination_continues"]()}</p>}
    </VerdictPanel>
  );
}
