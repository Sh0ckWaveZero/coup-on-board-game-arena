import { useMemo, useState, type CSSProperties } from "react";
import { Award, Crown, Shield, Sparkles, Swords, Zap } from "lucide-react";
import { ALL_ROLE_IDS, formatLog, ROLES, type GameView, type Lang } from "../../shared/engine";
import { roleColor } from "../theme";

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
  keyMoments: { index: number; raw: string; kind: string; tag: string }[];
  allEvents: { index: number; raw: string; kind: string; tag: string }[];
}

type SummaryEvent = SummaryData["allEvents"][number];
type Standing = SummaryData["standings"][number];

function classifyMoment(rawLine: string): { kind: string; tag: string; isKey: boolean } {
  if (/wins the court/i.test(rawLine)) return { kind: "win", tag: "★", isKey: true };
  if (/pays 7 coins to Coup/i.test(rawLine)) return { kind: "attack", tag: "⚡", isKey: true };
  if (/reveals the|declines proof|has the Duke\. The Reserve remains untouched|concedes the Embezzle/i.test(rawLine)) {
    return { kind: "reveal", tag: "✕", isKey: true };
  }
  if (/challenges /i.test(rawLine)) return { kind: "challenge", tag: "!", isKey: true };
  if (/claims a .* block|block stands|block fails/i.test(rawLine)) return { kind: "block", tag: "◈", isKey: true };
  if (/steals \d+ coin/i.test(rawLine)) return { kind: "steal", tag: "⇄", isKey: true };
  if (/embezzles \d+ coin|proves the /i.test(rawLine)) return { kind: "claim", tag: "✦", isKey: true };
  if (/passes\.|allows the action\./i.test(rawLine)) return { kind: "quiet", tag: "·", isKey: false };
  return { kind: "info", tag: "•", isKey: false };
}

function renderFormattedLine(rawLine: string, lang: Lang, playerNames: string[]) {
  const text = formatLog(rawLine, lang);
  const roleMap = new Map(ALL_ROLE_IDS.map((id) => [ROLES[id].name, roleColor(id)]));
  const sortedNames = [...new Set(playerNames.filter(Boolean))].sort((a, b) => b.length - a.length);
  const escapedNames = sortedNames.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const rolePattern = ALL_ROLE_IDS.map((id) => ROLES[id].name).join("|");
  const tokenRegex = new RegExp(
    `(\\d+\\s*(?:เหรียญ|coins?)|\\b(?:${rolePattern})\\b${escapedNames.length ? `|${escapedNames.join("|")}` : ""})`,
    "gi",
  );
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  const sortedNameSet = new Set(sortedNames);
  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) parts.push(text.slice(lastIndex, match.index));
    const token = match[0];
    const roleColor = roleMap.get(token);
    if (roleColor) {
      parts.push(
        <span key={key++} className="log-role" style={{ "--role-color": roleColor } as CSSProperties}>
          {token}
        </span>,
      );
    } else if (/^\d+\s*(?:เหรียญ|coins?)$/i.test(token)) {
      parts.push(<span key={key++} className="log-coin">{token}</span>);
    } else if (sortedNameSet.has(token)) {
      parts.push(<strong key={key++} className="log-player">{token}</strong>);
    } else {
      parts.push(token);
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return parts;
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
    const entry = { index: idx + 1, raw: line, kind: meta.kind, tag: meta.tag };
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

function SummaryKpis({ summary, lang }: { summary: SummaryData; lang: Lang }) {
  const th = lang === "th";
  return (
    <div className="match-summary__kpis">
      <div className="summary-kpi"><span className="summary-kpi__icon"><Swords size={16} /></span><div><strong>{summary.totalChallenges}</strong><small>{th ? `ท้าทาย (จับโกหกได้ ${summary.bluffsCaught})` : `Challenges (${summary.bluffsCaught} caught)`}</small></div></div>
      <div className="summary-kpi"><span className="summary-kpi__icon"><Shield size={16} /></span><div><strong>{summary.totalBlocks}</strong><small>{th ? "การบล็อก" : "Blocks claimed"}</small></div></div>
      <div className="summary-kpi"><span className="summary-kpi__icon"><Zap size={16} /></span><div><strong>{summary.totalCoups}</strong><small>{th ? "รัฐประหาร (Coup)" : "Coups launched"}</small></div></div>
      <div className="summary-kpi"><span className="summary-kpi__icon"><Award size={16} /></span><div><strong>{summary.totalReveals}</strong><small>{th ? "ไพ่ที่ถูกเปิดทิ้ง" : "Influences lost"}</small></div></div>
    </div>
  );
}

function standingHighlights(stats: PlayerStats, th: boolean) {
  return [
    stats.challenges > 0 ? (th ? `ท้าทาย ${stats.challenges}` : `${stats.challenges} chg`) : "",
    stats.blocks > 0 ? (th ? `บล็อก ${stats.blocks}` : `${stats.blocks} blk`) : "",
    stats.coups > 0 ? `Coup ${stats.coups}` : "",
    stats.steals > 0 ? (th ? `ขโมย ${stats.steals}` : `${stats.steals} stl`) : "",
  ].filter(Boolean);
}

function StandingIdentity({ player, isMe, lang }: {
  player: GameView["players"][number];
  isMe: boolean;
  lang: Lang;
}) {
  const factionLabel = player.faction === "loyalist"
    ? (lang === "th" ? "ฝ่ายผู้ภักดี" : "Loyalist")
    : (lang === "th" ? "ฝ่ายปฏิรูป" : "Reformist");
  return (
    <div className="summary-standing__name">
      <strong>{player.name}</strong>
      {isMe && <em>{lang === "th" ? "คุณ" : "You"}</em>}
      {player.faction && <span className={`faction-badge faction-badge--${player.faction}`}>{factionLabel}</span>}
    </div>
  );
}

function StandingInfluence({ player, stats, lang }: {
  player: GameView["players"][number];
  stats: PlayerStats;
  lang: Lang;
}) {
  const highlights = standingHighlights(stats, lang === "th");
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
      <span className="summary-standing__coins">{player.coins} <small>{lang === "th" ? "เหรียญ" : "c"}</small></span>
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
        <span>{lang === "th" ? "อันดับและไพ่ตอนจบ" : "Final standings & hands"}</span>
        <span>{standings.length}</span>
      </div>
      <ol className="summary-standings__list" tabIndex={0} aria-label={lang === "th" ? "อันดับและไพ่ตอนจบ" : "Final standings & hands"}>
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
  const th = lang === "th";
  return (
    <div className="summary-timeline">
      <div className="summary-subhead">
        <span>{th ? "ไทม์ไลน์เหตุการณ์" : "Match timeline"}</span>
        <div className="summary-timeline__tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "key"} onClick={() => onTabChange("key")}>
            {th ? `สำคัญ (${summary.keyMoments.length})` : `Key (${summary.keyMoments.length})`}
          </button>
          <button type="button" role="tab" aria-selected={tab === "all"} onClick={() => onTabChange("all")}>
            {th ? `ทั้งหมด (${summary.allEvents.length})` : `All (${summary.allEvents.length})`}
          </button>
        </div>
      </div>
      <div className="summary-timeline__list" role="region" aria-label={th ? "ไทม์ไลน์เหตุการณ์" : "Match timeline"} tabIndex={0}>
        {items.map((item) => (
          <p key={`${item.index}-${item.raw}`} className={`chronicle-entry chronicle-entry--${item.kind}`}>
            <span className="chronicle-badge" aria-hidden="true">{item.tag}</span>
            <span className="chronicle-text">{renderFormattedLine(item.raw, lang, playerNames)}</span>
          </p>
        ))}
      </div>
    </div>
  );
}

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
  const summary = useMemo(() => buildMatchSummary(game), [game]);
  const playerNames = useMemo(() => game.players.map((p) => p.name), [game.players]);
  const timelineItems = timelineTab === "key" ? summary.keyMoments : summary.allEvents;

  return (
    <section className="match-summary" aria-label={lang === "th" ? "บทสรุปเกมที่ผ่านมา" : "Match recap"}>
      <div className="match-summary__head">
        <div>
          <p className="eyebrow"><Sparkles size={13} /> {lang === "th" ? "บทสรุปแห่งราชสำนัก" : "COURT RECAP"}</p>
          <h3>{lang === "th" ? "สรุปเหตุการณ์และอันดับผู้เล่น" : "Match summary & final standings"}</h3>
        </div>
        <span className="match-summary__mode">
          {game.reformation ? "Reformation" : "Classic"} · {game.players.length} {lang === "th" ? "ผู้เล่น" : "players"} · {game.turnNumber} {lang === "th" ? "ตา" : "turns"}
        </span>
      </div>
      <SummaryKpis summary={summary} lang={lang} />
      <div className="match-summary__grid">
        <SummaryStandings standings={summary.standings} winnerId={game.winnerId} viewerId={viewerId} lang={lang} />
        <SummaryTimeline items={timelineItems} summary={summary} lang={lang} playerNames={playerNames} tab={timelineTab} onTabChange={setTimelineTab} />
      </div>
    </section>
  );
}
