import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { GameView } from "../../../shared/engine";
import { createEmptyRoleClaims, loadPlayerStats, recordFinishedMatch, type MatchDelta, type PlayerStats } from "../../lib/stats";

const emptyDelta = (): MatchDelta => ({
  challengesMade: 0,
  challengesWon: 0,
  bluffsAttempted: 0,
  bluffsSurvived: 0,
  blocksMade: 0,
  coupsLaunched: 0,
  roleClaims: createEmptyRoleClaims(),
});

/** Tracks bluff and challenge outcomes, and records the finished match once per game. */
export function useMatchTracking(
  game: GameView | null,
  room: { roomId: string | null; myId: string; isSpectator: boolean; roundNumber: number },
) {
  const { roomId, myId, isSpectator, roundNumber } = room;
  const soloMatchIdRef = useRef("");
  const recordedMatchKeyRef = useRef("");
  const [playerStats, setPlayerStats] = useState<PlayerStats>(() => loadPlayerStats());
  const playerStatsRef = useRef(playerStats);
  useLayoutEffect(() => {
    playerStatsRef.current = playerStats;
  });
  const [firstDelta] = useState(emptyDelta);
  const matchDeltaRef = useRef<MatchDelta>(firstDelta);
  const activeBluffRef = useRef(false);
  const activeChallengeRef = useRef(false);

  const resetMatchTracking = useCallback(() => {
    activeBluffRef.current = false;
    activeChallengeRef.current = false;
    matchDeltaRef.current = emptyDelta();
  }, []);

  useEffect(() => {
    if (!game || isSpectator) return;
    if (activeBluffRef.current) {
      if (game.phase === "loseInfluence" && game.loss?.outcome === "claimantLost" && game.loss.playerId === myId) {
        activeBluffRef.current = false;
      } else if (game.phase === "action" || game.phase === "finished") {
        matchDeltaRef.current.bluffsSurvived += 1;
        activeBluffRef.current = false;
      }
    }
    if (activeChallengeRef.current) {
      if (game.phase === "loseInfluence" && game.loss?.outcome === "claimantLost") {
        matchDeltaRef.current.challengesWon += 1;
        activeChallengeRef.current = false;
      } else if (game.phase === "loseInfluence" || game.phase === "action" || game.phase === "finished") {
        activeChallengeRef.current = false;
      }
    }
    // A player who joined after the round ended still sees its summary, but it was not their match to record.
    if (game.phase === "finished" && game.winnerId && game.players.some((p) => p.id === myId)) {
      const key = roomId
        ? `room:${roomId}:r${roundNumber}:t${game.turnNumber}:w${game.winnerId}`
        : (soloMatchIdRef.current || `solo:t${game.turnNumber}:w${game.winnerId}`);
      if (recordedMatchKeyRef.current === key) return;
      recordedMatchKeyRef.current = key;
      const winnerName = game.players.find((p) => p.id === game.winnerId)?.name ?? "";
      const delta = matchDeltaRef.current;
      setPlayerStats(
        recordFinishedMatch(
          playerStatsRef.current,
          {
            mode: game.reformation ? "reformation" : "classic",
            channel: roomId ? "online" : "solo",
            won: game.winnerId === myId,
            players: game.players.length,
            turns: game.turnNumber,
            winnerName,
          },
          delta,
          key,
        ),
      );
    }
  }, [game, isSpectator, myId, roomId, roundNumber]);

  return { playerStats, setPlayerStats, matchDeltaRef, activeBluffRef, activeChallengeRef, soloMatchIdRef, resetMatchTracking };
}
