import type { CSSProperties } from "react";
import { FactionThumb } from "../../components/FactionBadge";
import { SunCoin } from "../../components/SunCoin";
import { HouseCrest } from "../../components/HouseCrest";
import { ROLES, type ActionId, type GameView, type RoleId } from "../../../shared/engine";
import { m } from "../../../paraglide/messages";
import { slashArt } from "../../lib/cardArt";
import { roleColor } from "../../lib/theme";
import { actionArt } from "./actionArt";

type Player = GameView["players"][number];

/** Attacks one player aims at another by claiming a role. */
const DUEL_LABEL: Partial<Record<ActionId, () => string>> = {
  steal: m["turn.challenge_steal"],
  examine: m["turn.challenge_examine"],
  assassinate: m["turn.challenge_assassinate"],
};

function Side({ player, caption, className }: { player: Player; caption: string; className: string }) {
  return (
    <div className={`duel__side ${className}${player.faction ? ` duel__side--${player.faction}` : ""}`}>
      <span className="duel__emblem">
        <FactionThumb faction={player.faction} />
        <HouseCrest crest={player.crest} damaged={player.influence.some((card) => card.faceUp)} winner={false} />
      </span>
      <span className="duel__who"><strong>{player.name}</strong><small>{caption}</small></span>
    </div>
  );
}

/** The two players of a declared attack, once each, or null when the claim is not an attack on someone else. */
export function duelPlayers(game: GameView, viewerId: string) {
  const action = game.pending?.action;
  if (!action || game.challengeContext !== "action" || !DUEL_LABEL[action.id] || action.targetId === viewerId) return null;
  const actor = game.players.find((player) => player.id === game.pending?.actorId);
  const target = game.players.find((player) => player.id === action.targetId);
  // Within one faction (allowed once it stands alone) there are no sides to show, so the sentence says it.
  if (actor?.faction && actor.faction === target?.faction) return null;
  return actor && target ? { actor, target, actionId: action.id } : null;
}

/** The attack landing on the target, once: a blade cuts, coins leave for the thief, or a lens passes over the cards. */
function AttackEffect({ actionId }: { actionId: ActionId }) {
  switch (actionId) {
    case "assassinate": return <span className="duel-fx duel-fx--slash" style={{ backgroundImage: `url(${slashArt("assassinate", true)})` }} />;
    case "steal": return <span className="duel-fx duel-fx--coins">{Array.from({ length: 4 }, (_, index) => <i key={index}><SunCoin size={22} /></i>)}</span>;
    case "examine": return <span className="duel-fx duel-fx--lens" />;
    default: return null;
  }
}

/** Who is attacking whom. Decorative: the dialog's hidden description says the same in a sentence. */
export function Duel({ game, players, role, isAlly }: {
  game: GameView;
  players: NonNullable<ReturnType<typeof duelPlayers>>;
  role: RoleId;
  isAlly: boolean;
}) {
  const { actor, target, actionId } = players;
  return (
    <div className={`duel${isAlly ? " is-ally" : ""}`} style={{ "--role-color": roleColor(role) } as CSSProperties} aria-hidden="true">
      <Side player={actor} caption={`${m["turn.challenge_claims"]()} ${ROLES[role].name}`} className="duel__side--actor" />
      <span className="duel__action">{actionArt(game, actionId)}<b>{DUEL_LABEL[actionId]?.()}</b></span>
      <Side player={target} caption={isAlly ? m["turn.duel_ally"]() : m["turn.duel_target"]()} className="duel__side--target" />
      <AttackEffect actionId={actionId} />
    </div>
  );
}
