import { useState, type CSSProperties } from "react";
import { Shield, Sparkles, Swords, Trash2, Trophy, X } from "lucide-react";
import { ALL_ROLE_IDS, ROLES, type Lang, type RoleId } from "../../shared/engine";
import type { PlayerStats } from "../stats";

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
  const th = lang === "th";
  const winRate = stats.gamesPlayed > 0 ? Math.round((stats.wins / stats.gamesPlayed) * 100) : 0;
  const challengeAcc = stats.challengesMade > 0 ? Math.round((stats.challengesWon / stats.challengesMade) * 100) : 0;
  const bluffRate = stats.bluffsAttempted > 0 ? Math.round((stats.bluffsSurvived / stats.bluffsAttempted) * 100) : 0;

  const rankedRoles = [...ALL_ROLE_IDS]
    .map((role) => ({ role, count: stats.roleClaims[role] ?? 0 }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  return (
    <div
      className="turn-modal-backdrop turn-modal-backdrop--top is-entering"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="card-dialog-modal profile-modal is-entering" role="dialog" aria-modal="true" aria-labelledby="profile-modal-title">
        <button type="button" className="card-viewer__close" onClick={onClose} aria-label={th ? "ปิดหน้าสถิติ" : "Close stats"}>
          <X size={20} />
        </button>

        <div className="profile-modal__head">
          <p className="eyebrow">{th ? "สถิติส่วนตัวในเครื่อง" : "LOCAL PLAYER PROFILE"}</p>
          <h2 id="profile-modal-title">{playerName || (th ? "ผู้เล่นราชสำนัก" : "Court Player")}</h2>
        </div>

        <div className="profile-kpis">
          <article className="profile-kpi">
            <Trophy size={16} />
            <div>
              <strong>{stats.wins} / {stats.gamesPlayed}</strong>
              <small>{th ? `ชนะ (${winRate}%)` : `Wins (${winRate}%)`}</small>
            </div>
          </article>
          <article className="profile-kpi">
            <Swords size={16} />
            <div>
              <strong>{stats.challengesWon} / {stats.challengesMade}</strong>
              <small>{th ? `จับผิดสำเร็จ (${challengeAcc}%)` : `Challenges won (${challengeAcc}%)`}</small>
            </div>
          </article>
          <article className="profile-kpi">
            <Sparkles size={16} />
            <div>
              <strong>{stats.bluffsSurvived} / {stats.bluffsAttempted}</strong>
              <small>{th ? `บลัฟรอด (${bluffRate}%)` : `Bluffs survived (${bluffRate}%)`}</small>
            </div>
          </article>
          <article className="profile-kpi">
            <Shield size={16} />
            <div>
              <strong>{stats.blocksMade} · {stats.coupsLaunched}</strong>
              <small>{th ? "บล็อก · รัฐประหาร" : "Blocks · Coups"}</small>
            </div>
          </article>
        </div>

        <div className="profile-splits">
          <span>{th ? `เล่นกับบอท: ชนะ ${stats.soloWins}/${stats.soloGames}` : `Solo: ${stats.soloWins}/${stats.soloGames} won`}</span>
          <span>{th ? `ออนไลน์: ชนะ ${stats.onlineWins}/${stats.onlineGames}` : `Online: ${stats.onlineWins}/${stats.onlineGames} won`}</span>
          <span>{th ? `ชนะ Reformation: ${stats.reformationWins}` : `Reformation wins: ${stats.reformationWins}`}</span>
        </div>

        {rankedRoles.length > 0 && (
          <section className="profile-section">
            <h3>{th ? "บทบาทที่อ้างบ่อยที่สุด" : "Most claimed roles"}</h3>
            <div className="profile-roles">
              {rankedRoles.map(({ role, count }) => (
                <span key={role} className="profile-role-chip" style={{ "--role-color": ROLES[role].color } as CSSProperties}>
                  <span>{ROLES[role].name}</span>
                  <b>×{count}</b>
                </span>
              ))}
            </div>
          </section>
        )}

        <section className="profile-section">
          <h3>{th ? "แมตช์ล่าสุด" : "Recent matches"}</h3>
          {stats.recent.length === 0 ? (
            <p className="field-hint">{th ? "ยังไม่มีประวัติการเล่น — เล่นจบ 1 เกมเพื่อเริ่มบันทึก" : "Play a match to start recording local stats."}</p>
          ) : (
            <ol className="profile-recent">
              {stats.recent.slice(0, 6).map((item) => (
                <li key={item.id} className={item.won ? "is-win" : ""}>
                  <span className="profile-recent__badge">{item.won ? (th ? "ชนะ" : "WIN") : (th ? "แพ้" : "LOSS")}</span>
                  <span className="profile-recent__info">
                    {item.channel === "solo" ? (th ? "บอท" : "Solo") : (th ? "ออนไลน์" : "Online")} · {item.mode === "reformation" ? "Reformation" : "Classic"} · {item.players}{th ? "คน" : "p"} · {item.turns}{th ? "ตา" : "t"}
                  </span>
                  <small>{item.won ? (th ? "คุณ" : "You") : item.winnerName}</small>
                </li>
              ))}
            </ol>
          )}
        </section>

        <div className="profile-modal__foot">
          {!confirmReset ? (
            <button type="button" className="button button--quiet" disabled={stats.gamesPlayed === 0} onClick={() => setConfirmReset(true)}>
              <Trash2 size={14} /> {th ? "ล้างสถิติ" : "Reset stats"}
            </button>
          ) : (
            <div className="profile-reset-confirm">
              <span>{th ? "ยืนยันลบสถิติทั้งหมด?" : "Clear all local stats?"}</span>
              <button
                type="button"
                className="button button--danger"
                onClick={() => {
                  onReset();
                  setConfirmReset(false);
                }}
              >
                {th ? "ลบเลย" : "Confirm"}
              </button>
              <button type="button" className="button button--quiet" onClick={() => setConfirmReset(false)}>
                {th ? "ยกเลิก" : "Cancel"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
