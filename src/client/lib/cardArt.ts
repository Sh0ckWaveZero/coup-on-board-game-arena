import type { FactionId, RoleId } from "../../shared/engine";

declare const __ART_PATHS__: Record<string, string>;
const artPaths = typeof __ART_PATHS__ === "undefined" ? {} : __ART_PATHS__;

function artwork(name: string) {
  const path = `assets/${name}.webp`;
  return artPaths[path] ?? path;
}

export const courtArt = artwork("court");
export const tableArt = artwork("table");
/** Upright screens draw the cover as wide as the page; wide ones fill the page's height with it. scripts/build.ts preloads the same choice. */
export const COVER_SIZES = "(max-aspect-ratio: 6/5) 100vw, max(100vw, 150vh)";
export const COVER_WIDTHS = { "assets/court-cover-828.webp": 828, "assets/court-cover.webp": 1248 };
export const coverImage = {
  sizes: COVER_SIZES,
  srcSet: `${artwork("court-cover-828")} 828w, ${artwork("court-cover")} 1248w`,
  src: artwork("court-cover"),
};
export const actionIcons = artwork("court-actions");
export const houseCrests = artwork("house-crests");
export const coinArt = artwork("sun-coin");
export const cardBackArt = artwork("cards/card-back-coup-reformation-v2");
export const roleEmblems = artwork("role-emblems");
const roleFile = (role: RoleId) => `cards/${role === "inquisitor" ? "inquisitor-reformation" : role}`;
export const cardArt = (role: RoleId) => artwork(roleFile(role));
export const factionArt = (side: FactionId) => artwork(`cards/${side}-faction`);
export const slashArt = (name: "assassinate" | "coup", small: boolean) => artwork(`slash-${name}${small ? "-small" : ""}`);

// The role art and the card back also exist 128 and 512 px wide (src/client/assets/cards); the full file is 1024.
/** For art never drawn wider than 42 CSS px, which 128 px covers on a 3x screen. */
export const cardArtSmall = (role: RoleId) => artwork(`${roleFile(role)}-128`);
export const cardBackArtSmall = artwork("cards/card-back-coup-reformation-v2-128");
const widths = (name: string) => `${artwork(`${name}-128`)} 128w, ${artwork(`${name}-512`)} 512w, ${artwork(name)} 1024w`;
export const cardArtSet = (role: RoleId) => widths(roleFile(role));
export const cardBackArtSet = widths("cards/card-back-coup-reformation-v2");

// Spread onto an <img>. `sizes` and `srcSet` come before `src`, so no browser starts on `src` first.
/** A verdict or proof portrait, at most 320 px wide. */
export const portraitImage = (role: RoleId) => ({ sizes: "320px", srcSet: cardArtSet(role), src: cardArt(role) });
/** The back of a hidden card: `tiny` ones sit on the seats, the others in the hand. */
export const cardBackImage = (tiny: boolean) => ({ sizes: tiny ? "64px" : "240px", srcSet: cardBackArtSet, src: cardBackArt });

/** The widest a card is drawn, as measured: 169 px up to a 390 px screen, 240 px up to 1500 px, 310 px beyond. */
const cardSizes = "(max-width: 390px) 170px, (min-width: 1501px) 320px, 240px";

/** The portrait of a RoleCard, by the kind of card it is drawn on. */
export function roleCardImage(role: RoleId, card: { micro: boolean; compact: boolean; artworkOnly: boolean; showAbility: boolean }) {
  // Seats, the hand, exchange and verdict are on screen when they appear; only the galleries with ability text scroll.
  const onScreen = card.micro || card.artworkOnly || !card.showAbility;
  const loading: "eager" | "lazy" = onScreen ? "eager" : "lazy";
  // A card that is turned over must have its face in that same frame, not a blank one while it decodes.
  const decoding: "sync" | "async" = onScreen ? "sync" : "async";
  // The inspect view and the deal draw the art large: always the full file.
  if (card.artworkOnly) return { loading, decoding, src: cardArt(role) };
  return { loading, decoding, sizes: card.micro ? "64px" : cardSizes, srcSet: cardArtSet(role), src: cardArt(role) };
}
