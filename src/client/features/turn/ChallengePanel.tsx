import { cardArtSmall, cardBackArtSmall } from "../../lib/cardArt";
import { ROLES, type GameView, roleCopiesCount, type RoleId } from "../../../shared/engine";
import { m } from "../../../paraglide/messages";
import { LossCrest, PlayerName, RolePortrait, VerdictActions, VerdictOutcomes, VerdictPanel, youLose } from "./verdict";
import { Duel, duelPlayers } from "./Duel";
import { allyThreat, allyThreatText } from "./allyThreat";
import { type TurnResponsePanelProps, threatTitle } from "./turnModel";

/** How many copies of the claimed role the viewer can already account for. */
function claimEvidence(game: GameView, hiddenCards: TurnResponsePanelProps["hiddenCards"], role: RoleId) {
  const total = roleCopiesCount(game.players.length);
  const revealed = game.players.flatMap((player) => player.influence).filter((card) => card.faceUp && card.role === role).length;
  const mine = hiddenCards.filter((card) => card.role === role).length;
  const cards = Array.from({ length: total }, (_, index) => index < revealed ? "revealed" : index < revealed + mine ? "mine" : "unseen");
  const seen = Math.min(total, revealed + mine);
  const detail = m["turn.evidence_detail"]({ role: ROLES[role].name, total, revealed, mine });
  return seen === total
    ? { cards, detail, certain: true, text: m["turn.evidence_all"]() }
    : { cards, detail, certain: false, text: m["turn.evidence_seen"]({ seen, total }) };
}

type Evidence = ReturnType<typeof claimEvidence>;

/** The wording that depends on what is being challenged. An Embezzle claim is about not having a Duke. */
const CONTEXT_COPY = {
  action: {
    title: m["turn.challenge_title"], ifBluff: m["turn.short_if_bluff"], ifReal: m["turn.short_if_real"],
    bluffDetail: m["turn.challenge_bluff_action"], realDetail: () => m["turn.challenge_true_result"](),
  },
  block: {
    title: m["turn.challenge_block_title"], ifBluff: m["turn.short_if_bluff"], ifReal: m["turn.short_if_real"],
    bluffDetail: m["turn.challenge_bluff_block"], realDetail: () => m["turn.challenge_true_result"](),
  },
  embezzle: {
    title: m["turn.challenge_embezzle_title"], ifBluff: m["turn.short_has_duke"], ifReal: m["turn.short_no_duke"],
    bluffDetail: m["turn.challenge_duke_result"], realDetail: m["turn.challenge_no_duke_result"],
  },
};

/** What the claimed role would block, for example "your Steal". */
function BlockedAction({ game, viewerId }: { game: GameView; viewerId: string }) {
  const actor = game.players.find((player) => player.id === game.pending?.actorId);
  const owner = actor?.id === viewerId ? m["turn.owner_yours"]() : m["turn.owner_player"]({ name: actor?.name ?? "" });
  const after = m["turn.challenge_block_after"]({ owner });
  const actId = game.pending?.action.id;
  const actionName = actId === "foreignAid"
    ? m["turn.challenge_block_foreign_aid"]()
    : actId === "assassinate"
      ? m["turn.challenge_block_assassinate"]()
      : m["turn.challenge_block_steal"]();
  return <>{m["turn.challenge_block_before"]({ owner })} <strong className="log-action">{actionName}</strong>{after && <> {after}</>}</>;
}

/** What the claimed role would let the actor do. */
function ClaimedAction({ game, viewerId }: { game: GameView; viewerId: string }) {
  const targetId = game.pending?.action.targetId ?? "";
  const target = targetId === viewerId ? <strong className="log-player">{m["turn.you"]()}</strong> : <PlayerName game={game} id={targetId} />;
  const action = (label: string) => <strong className="log-action">{label}</strong>;
  switch (game.pending?.action.id) {
    case "steal": return <>{action(m["turn.challenge_steal"]())} {m["turn.challenge_from"]()} {target}</>;
    case "assassinate": return <>{action(m["turn.challenge_assassinate"]())} {target}</>;
    case "examine": {
      const mid = m["turn.challenge_examine_mid"]();
      return <>{action(m["turn.challenge_examine"]())} {mid && <>{mid} </>}{target}{m["turn.challenge_examine_tail"]()}</>;
    }
    case "taxes": {
      const prefix = m["turn.challenge_taxes_prefix"]();
      return <>{prefix && <>{prefix} </>}{action(m["turn.challenge_taxes"]())}</>;
    }
    default: return action(m["turn.challenge_exchange"]());
  }
}

/** The claim in words. The action is left out when the threat headline already names it. */
function ClaimText({ game, viewerId, role, withAction }: { game: GameView; viewerId: string; role: RoleId; withAction: boolean }) {
  if (game.challengeContext === "embezzle") return m["turn.challenge_embezzle_claim"]({ count: game.treasuryReserve });
  const ClaimAction = game.challengeContext === "block" ? BlockedAction : ClaimedAction;
  return (
    <>
      {m["turn.challenge_claims"]()} <span className="log-role">{ROLES[role].name}</span>
      {withAction && <> {m["turn.challenge_to"]()} <ClaimAction game={game} viewerId={viewerId} /></>}
    </>
  );
}

function EvidenceStrip({ evidence, role }: { evidence: Evidence; role: RoleId }) {
  return (
    <div className={`verdict-evidence${evidence.certain ? " is-certain" : ""}`}>
      <div className="verdict-evidence__cards" aria-hidden="true">
        {evidence.cards.map((kind, index) => (
          <img key={index} className={`is-${kind}`} src={kind === "unseen" ? cardBackArtSmall : cardArtSmall(role)} alt="" />
        ))}
      </div>
      <p>{evidence.text}</p>
    </div>
  );
}

/** What a challenge costs, and whom, if the claim is false or true. */
function ChallengeOutcomes({ game, viewerId, claimantId, copy }: {
  game: GameView;
  viewerId: string;
  claimantId: string;
  copy: (typeof CONTEXT_COPY)[keyof typeof CONTEXT_COPY];
}) {
  const name = game.players.find((player) => player.id === claimantId)?.name ?? m["turn.they"]();
  return (
    <VerdictOutcomes rows={[
      {
        label: copy.ifBluff({ name }),
        art: <LossCrest game={game} id={claimantId} />,
        result: m["turn.they_lose_one"]({ name }),
        detail: copy.bluffDetail({ name }),
        tone: "win",
      },
      {
        label: copy.ifReal({ name }),
        art: <LossCrest game={game} id={viewerId} />,
        result: youLose(1),
        detail: copy.realDetail({ name }),
        tone: "loss",
      },
    ]} />
  );
}

/** Who claims what and, when the target is on the viewer's side, that an ally is under attack. */
function ClaimLine({ game, viewerId, claimantId, role, withAction }: { game: GameView; viewerId: string; claimantId: string; role: RoleId; withAction: boolean }) {
  const ally = allyThreat(game, viewerId);
  return (
    <>
      <PlayerName game={game} id={claimantId} /> <ClaimText game={game} viewerId={viewerId} role={role} withAction={withAction} />
      {ally && <> · {allyThreatText(game, ally)}</>}
    </>
  );
}

export function ChallengeResponsePanel({ game, viewerId, hiddenCards, t, onChallenge }: TurnResponsePanelProps) {
  const pending = game.pending;
  const role = game.challengeRole;
  if (game.phase !== "challenge" || !pending || !role) return null;

  const context = game.challengeContext ?? "action";
  const copy = CONTEXT_COPY[context];
  const isEmbezzle = context === "embezzle";
  const claimantId = (context === "block" ? pending.blockerId : pending.actorId) ?? "";
  const threat = threatTitle(game, viewerId);
  const evidence = isEmbezzle ? null : claimEvidence(game, hiddenCards, role);
  const isAlly = Boolean(allyThreat(game, viewerId));
  const duel = duelPlayers(game, viewerId);
  const passDetail = m["turn.challenge_pass_result"]();

  return (
    <VerdictPanel game={game} playerId={claimantId} role={role} detail={evidence ? `${evidence.detail} ${passDetail}` : passDetail}
      title={isAlly && duel ? m["turn.ally_title"]({ ally: duel.target.name }) : copy.title()}
      duel={duel && <Duel game={game} players={duel} role={role} isAlly={isAlly} />}
      threat={threat}
      line={<ClaimLine game={game} viewerId={viewerId} claimantId={claimantId} role={role} withAction={!threat} />}>
      <div className="verdict-layout">
        <RolePortrait role={role} caption={isEmbezzle ? m["turn.challenge_no_duke"]() : ROLES[role].name} absent={isEmbezzle}
          held={evidence?.certain ? false : undefined} />
        {evidence && <EvidenceStrip evidence={evidence} role={role} />}
        <ChallengeOutcomes game={game} viewerId={viewerId} claimantId={claimantId} copy={copy} />
      </div>
      <VerdictActions answers={[
        { icon: "quiet", label: t("pass"), tone: "quiet", onClick: () => onChallenge("pass") },
        { icon: "challenge", label: t("challenge"), tone: "danger", onClick: () => onChallenge("challenge") },
      ]} />
    </VerdictPanel>
  );
}
