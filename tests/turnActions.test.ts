import { describe, expect, test } from "bun:test";
import { answerChallenge, chooseExamineCard, createGame, respondChallenge, submitAction, viewGameForPlayer, type GameState, type RoleId } from "../src/shared/engine";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ActionPanel } from "../src/client/features/turn/ActionPanel";
import { BlockResponsePanel } from "../src/client/features/turn/BlockPanel";
import { ChallengeResponsePanel } from "../src/client/features/turn/ChallengePanel";
import { deriveTurnActions, incomingThreat } from "../src/client/features/turn/turnModel";
import { TargetPanel } from "../src/client/features/turn/TargetPanel";

const setup = (coins: Record<string, number>) => {
  const game: GameState = createGame(
    Array.from({ length: 3 }, (_, index) => ({ id: `p${index}`, name: `Player ${index + 1}`, isBot: false })),
    "p0",
  );
  for (const player of game.players) player.coins = coins[player.id] ?? player.coins;
  const view = viewGameForPlayer(game, "p0");
  const me = view.players.find((player) => player.id === "p0")!;
  return (action: "steal" | "assassinate", target = "") => deriveTurnActions(view, "p0", me.faction, me.coins, true, action, target);
};

describe("turn dialog targets", () => {
  test("a rival with no coins is not offered as a steal target", () => {
    const steal = setup({ p0: 3, p1: 0, p2: 2 })("steal", "p1");
    expect(steal.effectiveAction.id).toBe("steal");
    expect(steal.rivals.map((player) => player.id)).toEqual(["p2"]);
    expect(steal.validTarget).toBe("");
  });

  test("other targeted actions still offer a rival with no coins", () => {
    const assassinate = setup({ p0: 3, p1: 0, p2: 2 })("assassinate", "p1");
    expect(assassinate.rivals.map((player) => player.id)).toEqual(["p1", "p2"]);
    expect(assassinate.validTarget).toBe("p1");
  });

  test("steal is unavailable when every rival has no coins", () => {
    const result = setup({ p0: 3, p1: 0, p2: 0 })("steal");
    const steal = result.availableActions.find((action) => action.id === "steal")!;
    expect(result.isActionUnavailable(steal)).toBe(true);
    expect(result.effectiveAction.id).not.toBe("steal");
  });

  test("the steal picker shows how many coins each rival gives up", () => {
    const render = (action: "steal" | "assassinate", target: string) => {
      const game = createGame(
        ["Me", "Morrow", "Rook"].map((name, index) => ({ id: `p${index}`, name, isBot: false })),
        "p0",
      );
      game.players[1].coins = 4;
      game.players[2].coins = 1;
      const view = viewGameForPlayer(game, "p0");
      const turn = deriveTurnActions(view, "p0", null, 3, true, action, target);
      const html = renderToStaticMarkup(createElement(TargetPanel, {
        game: view, lang: "en", effectiveAction: turn.effectiveAction, rivals: turn.rivals, validTarget: turn.validTarget,
        t: (key: string) => key, onBack() {}, onSelectTarget() {}, onDeclare() {},
      })).replaceAll("<!-- -->", "");
      return html;
    };
    const rook = render("steal", "p2");
    expect(rook).toContain("You take 2 coins");
    expect(rook).toContain("You take 1 coin<");
    expect(rook).toContain("Steal 1 coin from Rook");
    expect(render("steal", "p1")).toContain("Steal 2 coins from Morrow");
    const assassinate = render("assassinate", "p2");
    expect(assassinate).not.toContain("target-pill__gain");
    expect(assassinate).toContain("Assassinate Rook");
  });

  describe("block dialog marks each blocking role as held or bluffed", () => {
    const renderBlock = (hand: RoleId[]) => {
      const game = createGame(["Vela", "Me", "Rook"].map((name, index) => ({ id: `p${index}`, name, isBot: false })), "p0");
      game.players[1].influence = hand.map((role) => ({ role, faceUp: false }));
      submitAction(game, "p0", { id: "steal", targetId: "p1" });
      while (game.phase === "challenge") respondChallenge(game, game.currentResponderId!, "pass");
      expect(game.phase).toBe("block");
      const view = viewGameForPlayer(game, "p1");
      const hiddenCards = hand.map((role, index) => ({ index, role, faceUp: false }));
      const props = { game: view, viewerId: "p1", lang: "en", hiddenCards, t: (key: string) => key, onBlock() {} };
      const html = renderToStaticMarkup(createElement(BlockResponsePanel, props as never)).replaceAll("<!-- -->", "");
      const tags = (selector: RegExp) => [...html.matchAll(selector)].map((match) => match[1]);
      return {
        portraits: tags(/claim-status-mark (is-\w+)/g),
        captions: tags(/<figcaption>(\w+)<\/figcaption>/g),
        footer: html.slice(html.indexOf("verdict-footer")),
        html,
      };
    };

    test("holding neither Captain nor Ambassador marks both as bluffs", () => {
      const { portraits, footer, captions } = renderBlock(["assassin", "contessa"]);
      expect(portraits).toEqual(["is-bluff", "is-bluff"]);
      expect(footer).toContain("Block with Captain");
      expect(footer).not.toContain("claim-status");
      expect(captions).toEqual(["Captain", "Ambassador"]);
    });

    test("holding the Captain marks it as held and the Ambassador as a bluff", () => {
      const { portraits, footer, captions } = renderBlock(["captain", "contessa"]);
      expect(portraits).toEqual(["is-held", "is-bluff"]);
      expect(footer).toContain("Block with Captain");
      expect(footer).not.toContain("claim-status");
      expect(captions).toEqual(["Captain", "Ambassador"]);
    });
  });

  test("action cards mark claimed roles with the same held or bluff tag", () => {
    const game = createGame(["Me", "Vela", "Rook"].map((name, index) => ({ id: `p${index}`, name, isBot: false })), "p0");
    const hand: RoleId[] = ["assassin", "contessa"];
    game.players[0].influence = hand.map((role) => ({ role, faceUp: false }));
    const view = viewGameForPlayer(game, "p0");
    const turn = deriveTurnActions(view, "p0", null, 2, true, "income", "");
    const html = renderToStaticMarkup(createElement(ActionPanel, {
      ...turn, game: view, lang: "en", handCoins: 2, t: (key: string) => key,
      hiddenCards: hand.map((role, index) => ({ index, role, faceUp: false })),
      onSelectAction() {}, onOpenTargets() {}, onDeclare() {},
    } as never)).replaceAll("<!-- -->", "");
    // Claimed actions in card order: Tax (Duke), Assassinate, Steal (Captain), Exchange (Ambassador).
    const marks = [...html.matchAll(/claim-status-mark (is-\w+)/g)].map((match) => match[1]);
    expect(marks).toEqual(["is-bluff", "is-held", "is-bluff", "is-bluff"]);
  });
});

describe("actions aimed at the viewer", () => {
  // Rook acts, the viewer is "me" and Vela is a bystander.
  const declare = (action: "steal" | "examine" | "assassinate", targetId: string, coins = 5) => {
    const game = createGame(
      [["rook", "Rook"], ["me", "Me"], ["vela", "Vela"]].map(([id, name]) => ({ id, name, isBot: false })),
      "rook",
      null,
      { reformation: action === "examine" },
    );
    game.phase = "action";
    game.players.forEach((player, index) => {
      player.faction = game.reformation ? (index === 0 ? "loyalist" : "reformist") : player.faction;
      player.coins = player.id === "me" ? coins : 5;
    });
    submitAction(game, "rook", { id: action, targetId });
    return game;
  };
  const passAll = (game: GameState) => {
    for (const id of ["me", "vela"]) if (game.phase === "challenge") respondChallenge(game, id, "pass");
  };
  const threatTo = (game: GameState, id = "me") => incomingThreat(viewGameForPlayer(game, id), id);

  test("a steal takes two coins, or the last one", () => {
    expect(threatTo(declare("steal", "me"))).toEqual({ actionId: "steal", actorId: "rook", coinsLost: 2 });
    expect(threatTo(declare("steal", "me", 1))?.coinsLost).toBe(1);
  });

  test("examine and assassinate threaten cards, not coins", () => {
    for (const action of ["examine", "assassinate"] as const) {
      expect(threatTo(declare(action, "me"))).toEqual({ actionId: action, actorId: "rook", coinsLost: 0 });
    }
  });

  test("only the target is threatened", () => {
    expect(threatTo(declare("steal", "me"), "vela")).toBeNull();
    expect(threatTo(declare("steal", "vela"))).toBeNull();
  });

  test("the threat lasts through the block and the card choice, then ends", () => {
    const steal = declare("steal", "me");
    passAll(steal);
    expect(steal.phase).toBe("block");
    expect(threatTo(steal)?.actionId).toBe("steal");

    const examine = declare("examine", "me");
    passAll(examine);
    expect(examine.phase).toBe("examineSelect");
    expect(threatTo(examine)?.actionId).toBe("examine");
    chooseExamineCard(examine, "me", 0);
    expect(threatTo(examine)).toBeNull();
  });

  test("losing a card after a failed challenge is not shown as the steal", () => {
    const game = declare("steal", "me");
    game.players[0].influence[0].role = "captain";
    respondChallenge(game, "me", "challenge");
    if (game.phase === "challenge") respondChallenge(game, "vela", "pass");
    expect(game.phase).toBe("prove");
    expect(threatTo(game)).toBeNull();
    answerChallenge(game, "rook", "prove", 0);
    expect(game.phase).toBe("loseInfluence");
    expect(threatTo(game)).toBeNull();
  });

  test("the challenge names the victim in its heading and keeps the question", () => {
    const render = (targetId: string) => renderToStaticMarkup(createElement(ChallengeResponsePanel, {
      game: viewGameForPlayer(declare("steal", targetId), "me"), viewerId: "me", lang: "en", hiddenCards: [], t: (key: string) => key, onChallenge() {},
    } as never)).replaceAll("<!-- -->", "");
    const heading = (html: string) => html.match(/<h2[^>]*>(.*?)<\/h2>/)?.[1];
    expect(heading(render("me"))).toBe("Rook is stealing your coins!");
    expect(render("me")).toContain("Challenge?");
    expect(heading(render("vela"))).toBe("Challenge?");
  });
});
