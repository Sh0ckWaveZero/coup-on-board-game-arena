import { cardArt, cardBackArt } from "../../lib/cardArt";
import { ROLES, type GameView, roleCopiesCount, type RoleId } from "../../../shared/engine";
import { m } from "../../../paraglide/messages";
import { LossCrest, PlayerName, RolePortrait, VerdictActions, VerdictOutcomes, VerdictPanel, youLose } from "./verdict";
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

export function ChallengeResponsePanel({ game, viewerId, hiddenCards, t, onChallenge }: TurnResponsePanelProps) {
  const pending = game.pending;
  const role = game.challengeRole;
  if (game.phase !== "challenge" || !pending || !role) return null;

  const isBlock = game.challengeContext === "block";
  const isEmbezzle = game.challengeContext === "embezzle";
  const claimantId = (isBlock ? pending.blockerId : pending.actorId) ?? "";
  const name = game.players.find((player) => player.id === claimantId)?.name ?? m["turn.they"]();
  const actor = game.players.find((player) => player.id === pending.actorId);
  const targetId = pending.action.targetId ?? "";
  const target = targetId === viewerId ? <strong className="log-player">{m["turn.you"]()}</strong> : <PlayerName game={game} id={targetId} />;
  const actId = pending.action.id;
  const roleName = ROLES[role].name;
  const threat = threatTitle(game, viewerId);
  const evidence = isEmbezzle ? null : claimEvidence(game, hiddenCards, role);
  const actorOwner = actor?.id === viewerId ? m["turn.owner_yours"]() : m["turn.owner_player"]({ name: actor?.name ?? "" });
  const blockAfter = m["turn.challenge_block_after"]({ owner: actorOwner });
  const examineMid = m["turn.challenge_examine_mid"]();
  const taxesPrefix = m["turn.challenge_taxes_prefix"]();

  const blockActionName = actId === "foreignAid"
    ? m["turn.challenge_block_foreign_aid"]()
    : actId === "assassinate"
      ? m["turn.challenge_block_assassinate"]()
      : m["turn.challenge_block_steal"]();
  const actionPhrase = isBlock
    ? <>{m["turn.challenge_block_before"]({ owner: actorOwner })} <strong className="log-action">{blockActionName}</strong>{blockAfter && <> {blockAfter}</>}</>
    : actId === "steal"
      ? <><strong className="log-action">{m["turn.challenge_steal"]()}</strong> {m["turn.challenge_from"]()} {target}</>
      : actId === "assassinate"
        ? <><strong className="log-action">{m["turn.challenge_assassinate"]()}</strong> {target}</>
        : actId === "examine"
          ? <><strong className="log-action">{m["turn.challenge_examine"]()}</strong> {examineMid && <>{examineMid} </>}{target}{m["turn.challenge_examine_tail"]()}</>
          : actId === "taxes"
            ? <>{taxesPrefix && <>{taxesPrefix} </>}<strong className="log-action">{m["turn.challenge_taxes"]()}</strong></>
            : <strong className="log-action">{m["turn.challenge_exchange"]()}</strong>;

  return (
    <VerdictPanel game={game} playerId={claimantId} role={role} detail={[evidence?.detail, m["turn.challenge_pass_result"]()].filter(Boolean).join(" ")}
      title={isEmbezzle ? m["turn.challenge_embezzle_title"]() : isBlock ? m["turn.challenge_block_title"]() : m["turn.challenge_title"]()}
      threat={threat}
      line={<>
        <PlayerName game={game} id={claimantId} />{" "}
        {isEmbezzle
          ? m["turn.challenge_embezzle_claim"]({ count: game.treasuryReserve })
          : <>{m["turn.challenge_claims"]()} <span className="log-role">{roleName}</span>{!threat && <> {m["turn.challenge_to"]()} {actionPhrase}</>}</>}
      </>}>
      <div className="verdict-layout">
        <RolePortrait role={role} caption={isEmbezzle ? m["turn.challenge_no_duke"]() : roleName} absent={isEmbezzle}
          held={evidence?.certain ? false : undefined} />
        {evidence && (
          <div className={`verdict-evidence${evidence.certain ? " is-certain" : ""}`}>
            <div className="verdict-evidence__cards" aria-hidden="true">
              {evidence.cards.map((kind, index) => (
                <img key={index} className={`is-${kind}`} src={kind === "unseen" ? cardBackArt : cardArt(role)} alt="" />
              ))}
            </div>
            <p>{evidence.text}</p>
          </div>
        )}
        <VerdictOutcomes rows={[
          {
            label: isEmbezzle ? m["turn.short_has_duke"]({ name }) : m["turn.short_if_bluff"]({ name }),
            art: <LossCrest game={game} id={claimantId} />,
            result: m["turn.they_lose_one"]({ name }),
            detail: isEmbezzle ? m["turn.challenge_duke_result"]({ name }) : isBlock ? m["turn.challenge_bluff_block"]({ name }) : m["turn.challenge_bluff_action"]({ name }),
            tone: "win",
          },
          {
            label: isEmbezzle ? m["turn.short_no_duke"]({ name }) : m["turn.short_if_real"]({ name }),
            art: <LossCrest game={game} id={viewerId} />,
            result: youLose(1),
            detail: isEmbezzle ? m["turn.challenge_no_duke_result"]({ name }) : m["turn.challenge_true_result"](),
            tone: "loss",
          },
        ]} />
      </div>
      <VerdictActions answers={[
        { icon: "quiet", label: t("pass"), tone: "quiet", onClick: () => onChallenge("pass") },
        { icon: "challenge", label: t("challenge"), tone: "danger", onClick: () => onChallenge("challenge") },
      ]} />
    </VerdictPanel>
  );
}
