import { useState } from "react";
import { ALL_ROLE_IDS } from "../../../shared/engine";
import type { PlayerStats } from "../../lib/stats";

function percent(part: number, total: number) {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

export function useProfile(stats: PlayerStats) {
  const [confirmReset, setConfirmReset] = useState(false);
  const rankedRoles = [...ALL_ROLE_IDS]
    .map((role) => ({ role, count: stats.roleClaims[role] ?? 0 }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
  return {
    winRate: percent(stats.wins, stats.gamesPlayed),
    challengeAcc: percent(stats.challengesWon, stats.challengesMade),
    bluffRate: percent(stats.bluffsSurvived, stats.bluffsAttempted),
    rankedRoles,
    confirmReset,
    setConfirmReset,
  };
}
