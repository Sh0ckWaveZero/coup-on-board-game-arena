import type { FactionId, RoleId } from "../../shared/engine";

declare const __ART_PATHS__: Record<string, string>;
const artPaths = typeof __ART_PATHS__ === "undefined" ? {} : __ART_PATHS__;

function artwork(name: string) {
  const path = `assets/${name}.webp`;
  return artPaths[path] ?? path;
}

export const courtArt = artwork("court");
export const tableArt = artwork("table");
export const coverArt = artwork("court-cover");
export const actionIcons = artwork("court-actions");
export const houseCrests = artwork("house-crests");
export const coinArt = artwork("sun-coin");
export const cardBackArt = artwork("cards/card-back-coup-reformation-v2");
export const roleEmblems = artwork("role-emblems");
export const cardArt = (role: RoleId) => artwork(`cards/${role === "inquisitor" ? "inquisitor-reformation" : role}`);
export const factionArt = (side: FactionId) => artwork(`cards/${side}-faction`);
export const slashArt = (name: "assassinate" | "coup", small: boolean) => artwork(`slash-${name}${small ? "-small" : ""}`);
