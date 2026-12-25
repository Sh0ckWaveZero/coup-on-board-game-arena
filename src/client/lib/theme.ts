import type { FactionId, RoleId } from "../../shared/engine";

/** Role and faction colours live in CSS (`--role-*`, `--faction-*` on :root); components reference them by name. */
export const roleColor = (role: RoleId): string => `var(--role-${role})`;
export const factionColor = (faction: FactionId): string => `var(--faction-${faction})`;

const playerColors = [
  "#dfb557", "#659ad9", "#55b38b", "#da636c", "#ac85cf",
  "#db8c50", "#50b7bd", "#acbc60", "#cf7da6", "#9999db",
];

export function playerColor(crest: number) {
  return playerColors[crest % playerColors.length];
}
