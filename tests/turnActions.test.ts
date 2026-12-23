import { describe, expect, test } from "bun:test";
import { createGame, respondChallenge, submitAction, viewGameForPlayer, type GameState, type RoleId } from "../src/shared/engine";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ActionPanel, BlockResponsePanel, deriveTurnActions, TargetPanel } from "../src/client/components/TurnModal";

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
