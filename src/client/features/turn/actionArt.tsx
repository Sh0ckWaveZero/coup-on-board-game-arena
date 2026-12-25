import { actionIcons } from "../../lib/cardArt";
import type { ActionId, GameView } from "../../../shared/engine";

// Tile order in the 4 × 3 court-actions artwork.
export const actionTiles: Record<ActionId, number> = {
  income: 0, foreignAid: 1, coup: 2, taxes: 3,
  assassinate: 4, steal: 5, exchange: 6, examine: 7,
  convertSelf: 8, convertOther: 9, embezzle: 10,
};

/** Exchange has its own picture in Reformation, where the Inquisitor does it. */
export function actionTile(game: GameView, id: ActionId) {
  return id === "exchange" && game.reformation ? 11 : actionTiles[id];
}

export function courtArtwork(tile: number) {
  return {
    backgroundImage: `url(${actionIcons})`,
    backgroundPosition: `${(tile % 4) * 100 / 3}% ${Math.floor(tile / 4) * 50}%`,
    backgroundSize: "400% 300%",
  };
}

export const actionArt = (game: GameView, id: ActionId) => <span className="verdict-art" style={courtArtwork(actionTile(game, id))} />;
