import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { chooseStartingFaction, createGame, respondChallenge, submitAction, viewGameForPlayer, type ActionInput } from "../src/shared/engine";
import { allyThreat } from "../src/client/features/turn/allyThreat";
import { canAutoPass } from "../src/client/app/hooks/useTurnPrompt";
import { duelPlayers } from "../src/client/features/turn/Duel";
import { ChallengeResponsePanel } from "../src/client/features/turn/ChallengePanel";

/** p0 and p2 are Loyalists, p1 and p3 are Reformists. p0 acts first. */
function table(action: ActionInput, reformation = true) {
  const game = createGame(Array.from({ length: 4 }, (_, i) => ({ id: `p${i}`, name: `Player ${i}`, isBot: false })), "p0", null, { reformation });
  if (reformation) chooseStartingFaction(game, "p0", "loyalist");
  game.players[0].coins = 8;
  submitAction(game, "p0", action);
  return game;
}
const threatFor = (game: ReturnType<typeof table>, id: string) => allyThreat(viewGameForPlayer(game, id), id);

describe("attacks on the viewer's faction", () => {
  for (const id of ["steal", "examine", "assassinate", "coup"] as const) {
    test(`${id} warns only the target's own faction`, () => {
      const game = table({ id, targetId: "p1" });
      expect(threatFor(game, "p3")).toEqual({ actionId: id, actorId: "p0", targetId: "p1" });
      expect(threatFor(game, "p1")).toBeNull();
      expect(threatFor(game, "p0")).toBeNull();
      expect(threatFor(game, "p2")).toBeNull();
    });
  }

  test("actions without a target and Classic games warn nobody", () => {
    expect(threatFor(table({ id: "taxes" }), "p3")).toBeNull();
    expect(threatFor(table({ id: "steal", targetId: "p1" }, false), "p3")).toBeNull();
  });

  test("an eliminated ally is not warned", () => {
    const game = table({ id: "steal", targetId: "p1" });
    const view = viewGameForPlayer(game, "p3");
    view.players.find((player) => player.id === "p3")!.alive = false;
    expect(allyThreat(view, "p3")).toBeNull();
  });

  test("the challenge dialog tells an ally, and not the attacker's side", () => {
    const game = table({ id: "steal", targetId: "p1" });
    const panel = (viewerId: string) => renderToStaticMarkup(createElement(ChallengeResponsePanel, {
      game: viewGameForPlayer(game, viewerId), viewerId, lang: "en", hiddenCards: [], t: (key: string) => key, onChallenge: () => {},
    } as unknown as Parameters<typeof ChallengeResponsePanel>[0]));
    while (game.currentResponderId !== "p2") respondChallenge(game, game.currentResponderId!, "pass");
    expect(panel("p2")).not.toContain("is-ally");
    respondChallenge(game, "p2", "pass");
    expect(game.currentResponderId).toBe("p3");
    expect(panel("p3")).toContain("is-ally");
  });

  test("auto-pass leaves an attack on an ally to the player, and answers the rest", () => {
    const askedOf = (action: ActionInput, id: string) => {
      const game = table(action);
      while (game.currentResponderId !== id) respondChallenge(game, game.currentResponderId!, "pass");
      return canAutoPass(viewGameForPlayer(game, id), id);
    };
    expect(askedOf({ id: "steal", targetId: "p1" }, "p3")).toBe(false);
    expect(askedOf({ id: "steal", targetId: "p1" }, "p2")).toBe(true);
    expect(askedOf({ id: "taxes" }, "p3")).toBe(true);
    expect(canAutoPass(viewGameForPlayer(table({ id: "taxes" }), "p3"), "p3")).toBe(false);
  });

  test("an attack inside one faction is a plain claim, with no sides and no alert", () => {
    const game = table({ id: "steal", targetId: "p1" });
    const duel = () => duelPlayers(viewGameForPlayer(game, "p3"), "p3");
    expect(duel()).not.toBeNull();
    for (const player of game.players) player.faction = "reformist";
    expect(duel()).toBeNull();
    expect(threatFor(game, "p3")).toBeNull();
    for (const player of game.players) player.faction = null;
    expect(duel()).not.toBeNull();
  });
});
