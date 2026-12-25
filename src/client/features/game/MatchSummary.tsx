import { SunCoin } from "../../components/SunCoin";
import { useTabKeys } from "../../app/hooks/useTabKeys";
import type { CSSProperties } from "react";
import { Award, ChevronDown, Crown, Shield, Sparkles, Swords, Zap } from "lucide-react";
import { ROLES, type GameView, type Lang } from "../../../shared/engine";
import { roleColor } from "../../lib/theme";
import { m } from "../../../paraglide/messages";
import { ChronicleBadge } from "./ChronicleBadge";
import { renderLogTokens } from "../../lib/logFormat";
import type { PlayerStats, Standing, SummaryData, SummaryEvent, TimelineTab } from "./matchRecap";
import { useMatchSummary } from "./useMatchSummary";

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
      <ol role="list" className="summary-standings__list" tabIndex={0} aria-label={m["summary.standings_title"]()}>
        {standings.map((entry) => <StandingRow key={entry.player.id} entry={entry} winnerId={winnerId} viewerId={viewerId} lang={lang} />)}
      </ol>
    </div>
  );
}

function SummaryTimeline({ items, summary, lang, players, tab, onTabChange }: {
  items: SummaryEvent[];
  summary: SummaryData;
  lang: Lang;
  players: GameView["players"];
  tab: TimelineTab;
  onTabChange: (tab: TimelineTab) => void;
}) {
  const onTabKeyDown = useTabKeys();
  return (
    <div className="summary-timeline">
      <div className="summary-subhead">
        <span>{m["summary.timeline_title"]()}</span>
        <div className="summary-timeline__tabs" role="tablist" aria-label={m["summary.timeline_title"]()} onKeyDown={onTabKeyDown}>
          <button type="button" role="tab" id="summary-tab-key" tabIndex={tab === "key" ? 0 : -1} aria-selected={tab === "key"} onClick={() => onTabChange("key")}>
            {m["summary.tab_key"]({ count: summary.keyMoments.length })}
          </button>
          <button type="button" role="tab" id="summary-tab-all" tabIndex={tab === "all" ? 0 : -1} aria-selected={tab === "all"} onClick={() => onTabChange("all")}>
            {m["summary.tab_all"]({ count: summary.allEvents.length })}
          </button>
        </div>
      </div>
      <div className="summary-timeline__list" role="tabpanel" aria-labelledby={`summary-tab-${tab}`} tabIndex={0}>
        {items.map((item) => (
          <p key={`${item.index}-${item.raw}`} className={`chronicle-entry chronicle-entry--${item.kind}`}>
            <ChronicleBadge kind={item.kind} line={item.raw} />
            <span className="chronicle-text">{renderLogTokens(item.raw, lang, players)}</span>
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
  const { summary, timelineTab, setTimelineTab, timelineItems, open, rememberOpen } = useMatchSummary(game);
  const winnerName = game.players.find((p) => p.id === game.winnerId)?.name;

  return (
    <section className="match-summary" aria-label={m["summary.recap_label"]()}>
      <h2 className="visually-hidden">{m["summary.title"]()}</h2>
      <details
        className="match-summary__details"
        open={open}
        onToggle={(e) => rememberOpen(e.currentTarget.open)}
      >
        <summary className="match-summary__head">
          <span className="match-summary__title">
            <span className="eyebrow"><Sparkles size={13} /> {m["summary.eyebrow"]()}</span>
            <span className="match-summary__name">{m["summary.title"]()}</span>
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
          <SummaryTimeline items={timelineItems} summary={summary} lang={lang} players={game.players} tab={timelineTab} onTabChange={setTimelineTab} />
        </div>
      </details>
    </section>
  );
}
