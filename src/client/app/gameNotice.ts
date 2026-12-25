import { ROLES, type GameView } from "../../shared/engine";
import { m } from "../../paraglide/messages";
import { allyThreat, allyThreatText } from "../features/turn/allyThreat";

/** Something on the table the viewer should hear about once. A silent one counts as told without a toast. */
export type GameNotice = { key: string; text: string; silent: boolean };

/** Which of the viewer's cards the Inquisitor is looking at, since chance picked it. */
function examinedNotice(game: GameView, viewerId: string): GameNotice | null {
  const examine = game.phase === "examine" ? game.pending?.examine : null;
  if (examine?.targetId !== viewerId) return null;
  const role = game.players.find((player) => player.id === viewerId)?.influence[examine.slotIndex]?.role;
  if (!role) return null;
  const name = game.players.find((player) => player.id === game.pending?.actorId)?.name ?? m["turn.they"]();
  return {
    key: ["examined", game.turnNumber, examine.slotIndex, role].join(":"),
    text: m["turn.examined_card"]({ name, role: ROLES[role].name }),
    silent: false,
  };
}

/** A member of the viewer's faction is under attack. */
function allyNotice(game: GameView, viewerId: string): GameNotice | null {
  const threat = allyThreat(game, viewerId);
  if (!threat) return null;
  return {
    key: ["ally", game.turnNumber, threat.actorId, threat.actionId, threat.targetId].join(":"),
    text: allyThreatText(game, threat),
    // The challenge dialog already says it.
    silent: game.phase === "challenge" && game.currentResponderId === viewerId,
  };
}

export function gameNotice(game: GameView, viewerId: string): GameNotice | null {
  return examinedNotice(game, viewerId) ?? allyNotice(game, viewerId);
}
