import { describe, expect, test } from "bun:test";
import { chooseStartingFaction, createGame, respondChallenge, submitAction, viewGameForPlayer, type ActionInput } from "../src/shared/engine";
import { gameNotice } from "../src/client/app/gameNotice";

/** p0 and p2 are Loyalists, p1 and p3 are Reformists. p0 acts first. */
function table(action: ActionInput) {
  const game = createGame(Array.from({ length: 4 }, (_, i) => ({ id: `p${i}`, name: `Player ${i}`, isBot: false })), "p0", null, { reformation: true });
  chooseStartingFaction(game, "p0", "loyalist");
  submitAction(game, "p0", action);
  return game;
}
const noticeFor = (game: ReturnType<typeof table>, id: string) => gameNotice(viewGameForPlayer(game, id), id);

describe("game notices", () => {
  test("an attack on an ally keeps one key, and is silent only while the dialog says it", () => {
    const game = table({ id: "steal", targetId: "p1" });
    const early = noticeFor(game, "p3");
    expect(early?.silent).toBe(false);
    while (game.currentResponderId !== "p3") respondChallenge(game, game.currentResponderId!, "pass");
    expect(noticeFor(game, "p3")).toEqual({ ...early!, silent: true });
    expect(noticeFor(game, "p2")).toBeNull();
  });

  test("only the examined player learns which card is being looked at", () => {
    const game = table({ id: "examine", targetId: "p1" });
    while (game.phase === "challenge") respondChallenge(game, game.currentResponderId!, "pass");
    expect(game.phase).toBe("examine");
    expect(noticeFor(game, "p1")).toMatchObject({ silent: false });
    expect(noticeFor(game, "p1")?.key).toContain(game.pending!.examine!.role);
    expect(noticeFor(game, "p2")).toBeNull();
    expect(noticeFor(game, "p3")).toBeNull();
  });
});
