import { ROLES, type GameView } from "../../../shared/engine";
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

export function LoseInfluenceResponsePanel({ game, viewerId, lang, reduceMotion, hiddenCards, onLoseInfluence, onInspectRole }: TurnResponsePanelProps) {
  if (game.phase !== "loseInfluence") return null;

  const loss = game.loss;
  const actorName = game.players.find((player) => player.id === loss?.actorId)?.name ?? m["turn.rival"]();
  const embezzle = loss?.context === "embezzle";
  const caughtRole = loss?.outcome === "claimantLost" && !hiddenCards.some((card) => card.role === loss.role) ? loss.role : undefined;
  const embezzleBluff = loss?.context === "embezzle" && loss.outcome === "embezzleHasDuke";
  const embezzleTrue = loss?.context === "embezzle" && (loss.outcome === "challengerLost" || loss.outcome === "embezzleConceded");
  const challengerName = game.players.find((player) => player.id === loss?.challengerId)?.name ?? m["turn.rival"]();
  const title = loss?.reason === "coup"
    ? m["turn.loss_coup"]({ name: actorName })
    : loss?.reason === "assassinate"
      ? m["turn.loss_assassinate"]({ name: actorName })
      : loss?.outcome === "embezzleHasDuke"
        ? m["turn.loss_embezzle_has_duke"]()
        : loss?.outcome === "embezzleConceded"
          ? m["turn.loss_embezzle_conceded"]()
          : loss?.outcome === "challengerLost"
            ? embezzle ? m["turn.loss_embezzle_challenger_lost"]() : m["turn.loss_challenger_lost"]()
            : loss?.outcome === "claimantLost"
              ? caughtRole ? m["turn.loss_caught"]({ name: challengerName, role: ROLES[caughtRole].name }) : m["turn.loss_claimant_lost"]()
              : m["turn.loss_default"]();
  const lastCard = hiddenCards.length === 1;
  const assassinationContinues = loss?.outcome === "claimantLost" && loss.context === "block" && game.pending?.action.id === "assassinate";
  const provenClaim = loss?.outcome === "challengerLost" && loss.context !== "embezzle";
  const caughtBluff = loss?.outcome === "claimantLost" && loss.context !== "embezzle";

  return (
    <VerdictPanel game={game} playerId={lossCulprit(game) ?? viewerId} title={title} line={lastCard ? m["turn.loss_last"]() : m["turn.loss_sub"]()}
      detail={lastCard ? m["turn.loss_eliminated"]() : m["turn.loss_detail"]()}>
      {(provenClaim || caughtBluff || embezzleBluff || embezzleTrue) && (
        <div className="claim-status-result">
          <ClaimStatusLockup
            held={provenClaim || embezzleTrue}
            roleName={loss?.context === "embezzle" ? m["turn.challenge_no_duke"]() : loss?.role ? ROLES[loss.role].name : ""}
            labelOverride={loss?.context === "embezzle" ? embezzleBluff ? m["turn.claim_bluff"]() : m["turn.claim_true"]() : undefined}
            result
          />
        </div>
      )}
      <CardChoices cards={hiddenCards} lang={lang} reduceMotion={reduceMotion} tone="danger"
        label={(role) => m["turn.loss_discard"]({ role })} onChoose={onLoseInfluence} onInspectRole={onInspectRole} />
      {assassinationContinues && !lastCard && <p className="verdict-note is-loss">{m["turn.loss_assassination_continues"]()}</p>}
    </VerdictPanel>
  );
}
