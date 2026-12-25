import type { GameView } from "../../../shared/engine";
import { classifyLog } from "../../lib/logFormat";

export type TimelineTab = "key" | "all";

export interface PlayerStats {
  id: string;
  name: string;
  claims: number;
  challenges: number;
  bluffsCaught: number;
  blocks: number;
  coups: number;
  steals: number;
  eliminatedAtStep: number | null;
}

export interface SummaryData {
  totalChallenges: number;
  bluffsCaught: number;
  totalBlocks: number;
  totalCoups: number;
  totalSteals: number;
  totalReveals: number;
  standings: {
    rank: number;
    player: GameView["players"][number];
    stats: PlayerStats;
  }[];
  keyMoments: { index: number; raw: string; kind: string }[];
  allEvents: { index: number; raw: string; kind: string }[];
}

export type SummaryEvent = SummaryData["allEvents"][number];
export type Standing = SummaryData["standings"][number];

function classifyMoment(rawLine: string): { kind: string; isKey: boolean } {
  if (/wins the court/i.test(rawLine)) return { kind: "win", isKey: true };
  if (/pays 7 coins to Coup/i.test(rawLine)) return { kind: "attack", isKey: true };
  if (/reveals the|declines proof|has the Duke\. The Reserve remains untouched|concedes the Embezzle/i.test(rawLine)) {
    return { kind: "reveal", isKey: true };
  }
  if (/challenges /i.test(rawLine)) return { kind: "challenge", isKey: true };
  if (/claims a .* block|block stands|block fails/i.test(rawLine)) return { kind: "block", isKey: true };
  if (/steals \d+ coin/i.test(rawLine)) return { kind: "steal", isKey: true };
  if (/embezzles \d+ coin|proves the /i.test(rawLine)) return { kind: "claim", isKey: true };
  if (/passes\.|allows the action\./i.test(rawLine)) return { kind: "quiet", isKey: false };
  return { ...classifyLog(rawLine), isKey: false };
}

export function buildMatchSummary(game: GameView): SummaryData {
  const statsByName = new Map<string, PlayerStats>();
  const revealCountByName = new Map<string, number>();

  for (const p of game.players) {
    statsByName.set(p.name, {
      id: p.id,
      name: p.name,
      claims: 0,
      challenges: 0,
      bluffsCaught: 0,
      blocks: 0,
      coups: 0,
      steals: 0,
      eliminatedAtStep: null,
    });
    revealCountByName.set(p.name, 0);
  }

  // Sort names longest-first to match prefixes accurately
  const namesDesc = [...statsByName.keys()].sort((a, b) => b.length - a.length);
  const findLeadingPlayer = (line: string): PlayerStats | undefined => {
    for (const n of namesDesc) {
      if (line.startsWith(`${n} `) || line.startsWith(`${n}'s `)) {
        return statsByName.get(n);
      }
    }
    return undefined;
  };

  let totalChallenges = 0;
  let bluffsCaught = 0;
  let totalBlocks = 0;
  let totalCoups = 0;
  let totalSteals = 0;
  let totalReveals = 0;
  const keyMoments: SummaryData["keyMoments"] = [];
  const allEvents: SummaryData["allEvents"] = [];

  game.log.forEach((line, idx) => {
    const actor = findLeadingPlayer(line);
    if (/declares /i.test(line) && actor) actor.claims += 1;
    if (/challenges /i.test(line)) {
      totalChallenges += 1;
      if (actor) actor.challenges += 1;
    }
    if (/declines proof|has the Duke\. The Reserve remains untouched|concedes the Embezzle/i.test(line)) {
      bluffsCaught += 1;
      if (actor) actor.bluffsCaught += 1;
    }
    if (/claims a .* block/i.test(line)) {
      totalBlocks += 1;
      if (actor) actor.blocks += 1;
    }
    if (/pays 7 coins to Coup/i.test(line)) {
      totalCoups += 1;
      if (actor) actor.coups += 1;
    }
    if (/steals \d+ coin/i.test(line)) {
      totalSteals += 1;
      if (actor) actor.steals += 1;
    }
    if (/reveals the /i.test(line)) {
      totalReveals += 1;
      if (actor) {
        const count = (revealCountByName.get(actor.name) ?? 0) + 1;
        revealCountByName.set(actor.name, count);
        const totalCards = game.players.find((p) => p.id === actor.id)?.influence.length ?? 2;
        if (count >= totalCards && actor.eliminatedAtStep === null) {
          actor.eliminatedAtStep = idx;
        }
      }
    }

    const meta = classifyMoment(line);
    const entry = { index: idx + 1, raw: line, kind: meta.kind };
    allEvents.push(entry);
    if (meta.isKey) keyMoments.push(entry);
  });

  const sortedPlayers = game.players.toSorted((a, b) => {
    if (a.id === game.winnerId) return -1;
    if (b.id === game.winnerId) return 1;
    const stepA = statsByName.get(a.name)?.eliminatedAtStep ?? -1;
    const stepB = statsByName.get(b.name)?.eliminatedAtStep ?? -1;
    if (stepA !== stepB) return stepB - stepA; // Eliminated later = higher rank
    return b.coins - a.coins;
  });

  const standings = sortedPlayers.map((player, idx) => ({
    rank: idx + 1,
    player,
    stats: statsByName.get(player.name)!,
  }));

  return {
    totalChallenges,
    bluffsCaught,
    totalBlocks,
    totalCoups,
    totalSteals,
    totalReveals,
    standings,
    keyMoments,
    allEvents,
  };
}
