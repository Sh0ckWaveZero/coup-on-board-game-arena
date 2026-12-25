import { useState, type CSSProperties } from "react";
import { Shield, Sparkles, Swords, Trash2, Trophy, X } from "lucide-react";
import { ALL_ROLE_IDS, ROLES, type Lang, type RoleId } from "../../../shared/engine";
import type { PlayerStats } from "../../lib/stats";
import { ModalDialog } from "../../components/ModalDialog";
import { roleColor } from "../../lib/theme";
import { m } from "../../../paraglide/messages";

function ProfileKpis({ stats, winRate, challengeAcc, bluffRate }: {
  stats: PlayerStats;
  winRate: number;
  challengeAcc: number;
  bluffRate: number;
}) {
  return (
    <div className="profile-kpis">
      <article className="profile-kpi"><Trophy size={16} /><div><strong>{stats.wins} / {stats.gamesPlayed}</strong><small>{m["profile.kpi_wins"]({ rate: winRate })}</small></div></article>
      <article className="profile-kpi"><Swords size={16} /><div><strong>{stats.challengesWon} / {stats.challengesMade}</strong><small>{m["profile.kpi_challenges"]({ rate: challengeAcc })}</small></div></article>
      <article className="profile-kpi"><Sparkles size={16} /><div><strong>{stats.bluffsSurvived} / {stats.bluffsAttempted}</strong><small>{m["profile.kpi_bluffs"]({ rate: bluffRate })}</small></div></article>
      <article className="profile-kpi"><Shield size={16} /><div><strong>{stats.blocksMade} · {stats.coupsLaunched}</strong><small>{m["profile.kpi_blocks_coups"]()}</small></div></article>
    </div>
  );
}

function ProfileHistory({ stats, rankedRoles }: {
  stats: PlayerStats;
  rankedRoles: { role: RoleId; count: number }[];
}) {
  return (
    <>
      <div className="profile-splits">
        <span>{m["profile.split_solo"]({ wins: stats.soloWins, games: stats.soloGames })}</span>
        <span>{m["profile.split_online"]({ wins: stats.onlineWins, games: stats.onlineGames })}</span>
        <span>{m["profile.split_reformation"]({ wins: stats.reformationWins })}</span>
      </div>
      {rankedRoles.length > 0 && (
        <section className="profile-section">
          <h3>{m["profile.most_claimed"]()}</h3>
          <div className="profile-roles">
            {rankedRoles.map(({ role, count }) => (
              <span key={role} className="profile-role-chip" style={{ "--role-color": roleColor(role) } as CSSProperties}>
                <span>{ROLES[role].name}</span><b>×{count}</b>
              </span>
            ))}
          </div>
        </section>
      )}
      <section className="profile-section">
        <h3>{m["profile.recent_matches"]()}</h3>
        {stats.recent.length === 0 ? (
          <p className="field-hint">{m["profile.recent_empty"]()}</p>
        ) : (
          <ol className="profile-recent">
            {stats.recent.slice(0, 6).map((item) => (
              <li key={item.id} className={item.won ? "is-win" : ""}>
                <span className="profile-recent__badge">{item.won ? m["profile.result_win"]() : m["profile.result_loss"]()}</span>
                <span className="profile-recent__info">
                  {item.channel === "solo" ? m["profile.channel_solo"]() : m["profile.channel_online"]()} · {item.mode === "reformation" ? "Reformation" : "Classic"} · {m["profile.players_short"]({ count: item.players })} · {m["profile.turns_short"]({ count: item.turns })}
                </span>
                <small>{item.won ? m["profile.you"]() : item.winnerName}</small>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}

function ProfileActions({ stats, confirmReset, onConfirmReset, onReset }: {
  stats: PlayerStats;
  confirmReset: boolean;
  onConfirmReset: (value: boolean) => void;
  onReset: () => void;
}) {
  const handleReset = () => {
    onReset();
    onConfirmReset(false);
  };
  return (
    <div className="profile-modal__foot">
      {!confirmReset ? (
        <button type="button" className="button button--quiet" disabled={stats.gamesPlayed === 0} onClick={() => onConfirmReset(true)}>
          <Trash2 size={14} /> {m["profile.reset_stats"]()}
        </button>
      ) : (
        <div className="profile-reset-confirm">
          <span>{m["profile.reset_prompt"]()}</span>
          <button type="button" className="button button--danger" onClick={handleReset}>{m["profile.reset_confirm"]()}</button>
          <button type="button" className="button button--quiet" onClick={() => onConfirmReset(false)}>{m["profile.reset_cancel"]()}</button>
        </div>
      )}
    </div>
  );
}

export function ProfileModal({
  stats,
  playerName,
  lang,
  onReset,
  onClose,
}: {
  stats: PlayerStats;
  playerName: string;
  lang: Lang;
  onReset: () => void;
  onClose: () => void;
}) {
  const [confirmReset, setConfirmReset] = useState(false);
  const winRate = stats.gamesPlayed > 0 ? Math.round((stats.wins / stats.gamesPlayed) * 100) : 0;
  const challengeAcc = stats.challengesMade > 0 ? Math.round((stats.challengesWon / stats.challengesMade) * 100) : 0;
  const bluffRate = stats.bluffsAttempted > 0 ? Math.round((stats.bluffsSurvived / stats.bluffsAttempted) * 100) : 0;
  const rankedRoles = [...ALL_ROLE_IDS]
    .map((role) => ({ role, count: stats.roleClaims[role] ?? 0 }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  return (
    <ModalDialog className="card-dialog-modal profile-modal is-entering" labelledBy="profile-modal-title" layer="top" onDismiss={onClose}>
      <button type="button" className="card-viewer__close" onClick={onClose} aria-label={m["profile.close"]()}>
        <X size={20} />
      </button>
      <div className="profile-modal__head">
        <p className="eyebrow">{m["profile.eyebrow"]()}</p>
        <h2 id="profile-modal-title">{playerName || m["profile.default_name"]()}</h2>
      </div>
      <ProfileKpis stats={stats} winRate={winRate} challengeAcc={challengeAcc} bluffRate={bluffRate} />
      <ProfileHistory stats={stats} rankedRoles={rankedRoles} />
      <ProfileActions stats={stats} confirmReset={confirmReset} onConfirmReset={setConfirmReset} onReset={onReset} />
    </ModalDialog>
  );
}
