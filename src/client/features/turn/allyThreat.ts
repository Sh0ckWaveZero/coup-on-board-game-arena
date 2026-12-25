import type { GameView } from "../../../shared/engine";
import { m } from "../../../paraglide/messages";

const HOSTILE = ["steal", "examine", "assassinate", "coup"] as const;
export type AllyThreat = { actionId: (typeof HOSTILE)[number]; actorId: string; targetId: string };

/** A rival faction's attack on another member of the viewer's faction, from its declaration until it lands. */
export function allyThreat(game: GameView, viewerId: string): AllyThreat | null {
  const { pending } = game;
  const actionId = HOSTILE.find((id) => id === pending?.action.id);
  const targetId = pending?.action.targetId;
  if (!pending || !actionId || !targetId || targetId === viewerId) return null;
  // Nobody can answer a Coup, so it is first seen when the target picks a card to lose.
  const live = actionId === "coup"
    ? game.phase === "loseInfluence"
    : (game.phase === "challenge" && game.challengeContext === "action") || game.phase === "block" || game.phase === "examineSelect";
  const find = (id: string) => game.players.find((player) => player.id === id);
  const viewer = find(viewerId);
  if (!live || !viewer?.alive || !viewer.faction) return null;
  if (find(targetId)?.faction !== viewer.faction || find(pending.actorId)?.faction === viewer.faction) return null;
  return { actionId, actorId: pending.actorId, targetId };
}

export function allyThreatText(game: GameView, threat: AllyThreat): string {
  const nameOf = (id: string) => game.players.find((player) => player.id === id)?.name ?? m["turn.they"]();
  const names = { actor: nameOf(threat.actorId), ally: nameOf(threat.targetId) };
  switch (threat.actionId) {
    case "steal": return m["turn.ally_steal"](names);
    case "examine": return m["turn.ally_examine"](names);
    case "assassinate": return m["turn.ally_assassinate"](names);
    case "coup": return m["turn.ally_coup"](names);
  }
}
