import { historyOf, type GameView } from "../../../shared/engine";

/** What one player did this game, grouped by turn, newest turn first. */
export function usePlayerHistory(game: GameView, playerId: string) {
  // History only grows, so an entry keeps its position for the whole game.
  const entries = historyOf(game.history, playerId).map((entry, id) => ({ id, entry }));
  const player = game.players.find((p) => p.id === playerId);
  return {
    player,
    entries,
    turns: [...Map.groupBy(entries, ({ entry }) => entry.turn)].toReversed(),
    claims: game.claimHistory[playerId] ?? [],
    revealed: player?.influence.filter((card) => card.faceUp).length ?? 0,
  };
}
