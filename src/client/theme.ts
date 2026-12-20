import type { FactionId, RoleId } from "../shared/engine";

/** Role and faction colours live in CSS (`--role-*`, `--faction-*` on :root); components reference them by name. */
export const roleColor = (role: RoleId): string => `var(--role-${role})`;
export const factionColor = (faction: FactionId): string => `var(--faction-${faction})`;
