import { SunCoin } from "./SunCoin";
import { useMemo, useState, type CSSProperties } from "react";
import { Award, ChevronDown, Crown, Shield, Sparkles, Swords, Zap } from "lucide-react";
import { ROLES, type GameView, type Lang } from "../../shared/engine";
import { roleColor } from "../theme";
import { m } from "../../paraglide/messages";
import { ChronicleBadge } from "./ChronicleBadge";
import { classifyLog, renderLogTokens } from "../logFormat";

interface PlayerStats {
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

interface SummaryData {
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

type SummaryEvent = SummaryData["allEvents"][number];
type Standing = SummaryData["standings"][number];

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

function buildMatchSummary(game: GameView): SummaryData {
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

  const sortedPlayers = [...game.players].sort((a, b) => {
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

function SummaryKpis({ summary }: { summary: SummaryData; lang: Lang }) {
  return (
    <div className="match-summary__kpis">
      <div className="summary-kpi"><span className="summary-kpi__icon"><Swords size={16} /></span><div><strong>{summary.totalChallenges}</strong><small>{m["summary.kpi_challenges"]({ caught: summary.bluffsCaught })}</small></div></div>
      <div className="summary-kpi"><span className="summary-kpi__icon"><Shield size={16} /></span><div><strong>{summary.totalBlocks}</strong><small>{m["summary.kpi_blocks"]()}</small></div></div>
      <div className="summary-kpi"><span className="summary-kpi__icon"><Zap size={16} /></span><div><strong>{summary.totalCoups}</strong><small>{m["summary.kpi_coups"]()}</small></div></div>
      <div className="summary-kpi"><span className="summary-kpi__icon"><Award size={16} /></span><div><strong>{summary.totalReveals}</strong><small>{m["summary.kpi_reveals"]()}</small></div></div>
    </div>
  );
}

function standingHighlights(stats: PlayerStats) {
  return [
    stats.challenges > 0 ? m["summary.stat_challenges"]({ count: stats.challenges }) : "",
    stats.blocks > 0 ? m["summary.stat_blocks"]({ count: stats.blocks }) : "",
    stats.coups > 0 ? `Coup ${stats.coups}` : "",
    stats.steals > 0 ? m["summary.stat_steals"]({ count: stats.steals }) : "",
  ].filter(Boolean);
}

function StandingIdentity({ player, isMe }: {
  player: GameView["players"][number];
  isMe: boolean;
  lang: Lang;
}) {
  const factionLabel = player.faction === "loyalist"
    ? m["summary.faction_loyalist"]()
    : m["summary.faction_reformist"]();
  return (
    <div className="summary-standing__name">
      <strong>{player.name}</strong>
      {isMe && <em>{m["summary.you"]()}</em>}
      {player.faction && <span className={`faction-badge faction-badge--${player.faction}`}>{factionLabel}</span>}
    </div>
  );
}

function StandingInfluence({ player, stats }: {
  player: GameView["players"][number];
  stats: PlayerStats;
  lang: Lang;
}) {
  const highlights = standingHighlights(stats);
  return (
    <div className="summary-standing__roles">
      {player.influence.map((card) => card.role ? (
        <span key={card.index} className={`summary-role-chip${card.faceUp ? " is-lost" : ""}`} style={{ "--role-color": roleColor(card.role) } as CSSProperties}>
          {ROLES[card.role].name}
        </span>
      ) : null)}
      {highlights.length > 0 && <span className="summary-standing__stats">{highlights.join(" · ")}</span>}
    </div>
  );
}

function StandingRow({ entry, winnerId, viewerId, lang }: {
  entry: Standing;
  winnerId: string | null;
  viewerId: string;
  lang: Lang;
}) {
  const { rank, player, stats } = entry;
  const isWin = player.id === winnerId;
  const isMe = player.id === viewerId;
  return (
    <li className={`summary-standing${isWin ? " is-winner" : ""}${isMe ? " is-you" : ""}`}>
      <span className="summary-standing__rank">{isWin ? <Crown size={14} /> : `#${rank}`}</span>
      <div className="summary-standing__info">
        <StandingIdentity player={player} isMe={isMe} lang={lang} />
        <StandingInfluence player={player} stats={stats} lang={lang} />
      </div>
      <span className="summary-standing__coins"><SunCoin size={16} /> {player.coins} <small>{m["summary.coins_unit"]()}</small></span>
    </li>
  );
}

function SummaryStandings({ standings, winnerId, viewerId, lang }: {
  standings: Standing[];
  winnerId: string | null;
  viewerId: string;
  lang: Lang;
}) {
  return (
    <div className="summary-standings">
      <div className="summary-subhead">
        <span>{m["summary.standings_title"]()}</span>
        <span>{standings.length}</span>
      </div>
      <ol className="summary-standings__list" tabIndex={0} aria-label={m["summary.standings_title"]()}>
        {standings.map((entry) => <StandingRow key={entry.player.id} entry={entry} winnerId={winnerId} viewerId={viewerId} lang={lang} />)}
      </ol>
    </div>
  );
}

function SummaryTimeline({ items, summary, lang, playerNames, tab, onTabChange }: {
  items: SummaryEvent[];
  summary: SummaryData;
  lang: Lang;
  playerNames: string[];
  tab: "key" | "all";
  onTabChange: (tab: "key" | "all") => void;
}) {
  return (
    <div className="summary-timeline">
      <div className="summary-subhead">
        <span>{m["summary.timeline_title"]()}</span>
        <div className="summary-timeline__tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "key"} onClick={() => onTabChange("key")}>
            {m["summary.tab_key"]({ count: summary.keyMoments.length })}
          </button>
          <button type="button" role="tab" aria-selected={tab === "all"} onClick={() => onTabChange("all")}>
            {m["summary.tab_all"]({ count: summary.allEvents.length })}
          </button>
        </div>
      </div>
      <div className="summary-timeline__list" role="region" aria-label={m["summary.timeline_title"]()} tabIndex={0}>
        {items.map((item) => (
          <p key={`${item.index}-${item.raw}`} className={`chronicle-entry chronicle-entry--${item.kind}`}>
            <ChronicleBadge kind={item.kind} line={item.raw} />
            <span className="chronicle-text">{renderLogTokens(item.raw, lang, playerNames)}</span>
          </p>
        ))}
      </div>
    </div>
  );
}

const RECAP_OPEN_KEY = "court-recap-open";

export function MatchSummary({
  game,
  viewerId,
  lang,
}: {
  game: GameView;
  viewerId: string;
  lang: Lang;
}) {
  const [timelineTab, setTimelineTab] = useState<"key" | "all">("key");
  const [open, setOpen] = useState(() => localStorage.getItem(RECAP_OPEN_KEY) !== "false");
  const summary = useMemo(() => buildMatchSummary(game), [game]);
  const playerNames = useMemo(() => game.players.map((p) => p.name), [game.players]);
  const timelineItems = timelineTab === "key" ? summary.keyMoments : summary.allEvents;
  const winnerName = game.players.find((p) => p.id === game.winnerId)?.name;

  return (
    <section className="match-summary" aria-label={m["summary.recap_label"]()}>
      <details
        className="match-summary__details"
        open={open}
        onToggle={(e) => {
          const next = e.currentTarget.open;
          setOpen(next);
          localStorage.setItem(RECAP_OPEN_KEY, String(next));
        }}
      >
        <summary className="match-summary__head" title={m["summary.toggle_hint"]()}>
          <span className="match-summary__title">
            <span className="eyebrow"><Sparkles size={13} /> {m["summary.eyebrow"]()}</span>
            <h3>{m["summary.title"]()}</h3>
          </span>
          <span className="match-summary__meta">
            {winnerName && <span className="match-summary__mode match-summary__winner"><Crown size={13} /> {m["summary.winner_meta"]({ name: winnerName })}</span>}
            <span className="match-summary__mode">
              {m["summary.mode_meta"]({ mode: game.reformation ? "Reformation" : "Classic", players: game.players.length, turns: game.turnNumber })}
            </span>
            <ChevronDown size={18} className="match-summary__chevron" aria-hidden="true" />
          </span>
        </summary>
        <SummaryKpis summary={summary} lang={lang} />
        <div className="match-summary__grid">
          <SummaryStandings standings={summary.standings} winnerId={game.winnerId} viewerId={viewerId} lang={lang} />
          <SummaryTimeline items={timelineItems} summary={summary} lang={lang} playerNames={playerNames} tab={timelineTab} onTabChange={setTimelineTab} />
        </div>
      </details>
    </section>
  );
}
