import { useEffect, useRef, useState } from "react";
import { ALL_ROLE_IDS } from "../../../shared/engine";
import type { PlayerStats } from "../../lib/stats";

function percent(part: number, total: number) {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

export function useProfile(stats: PlayerStats) {
  const [confirmReset, setConfirmReset] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const resetRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const wasConfirmingRef = useRef(false);
  // Asking and answering swap the pressed button for another one, so focus follows. After a reset there is nothing left to reset.
  useEffect(() => {
    if (confirmReset) cancelRef.current?.focus();
    else if (wasConfirmingRef.current) (resetRef.current?.disabled ? closeRef : resetRef).current?.focus();
    wasConfirmingRef.current = confirmReset;
  }, [confirmReset]);
  const rankedRoles = ALL_ROLE_IDS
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
    closeRef,
    resetRef,
    cancelRef,
  };
}
