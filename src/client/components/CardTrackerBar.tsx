import type { CSSProperties } from "react";
import { REFORMATION_ROLE_IDS, ROLE_IDS, ROLES, roleCopiesCount, type GameView, type Lang, type RoleId } from "../../shared/engine";
import { RoleInsignia } from "./RoleCard";
import { roleColor } from "../theme";

export function CardTrackerBar({
  game,
  lang,
  onInspectRole,
}: {
  game: GameView;
  lang: Lang;
  onInspectRole: (role: RoleId) => void;
}) {
  const activeRoles = game.reformation ? REFORMATION_ROLE_IDS : ROLE_IDS;
  const totalPerRole = roleCopiesCount(game.players.length);

  const deadCounts: Record<RoleId, number> = {
    duke: 0,
    assassin: 0,
    captain: 0,
    ambassador: 0,
    inquisitor: 0,
    contessa: 0,
  };
  for (const player of game.players) {
    for (const card of player.influence) {
      if (card.faceUp && card.role) {
        deadCounts[card.role] += 1;
      }
    }
  }

  return (
    <div className="card-tracker-bar" aria-label={lang === "th" ? "ตัวนับไพ่ที่เปิดเผยแล้ว" : "Revealed card counter"}>
      <span className="card-tracker-bar__label">
        {lang === "th" ? "ไพ่เปิดแล้ว" : "Dead cards"}
      </span>
      <div className="card-tracker-bar__chips">
        {activeRoles.map((role) => {
          const dead = deadCounts[role];
          const allDead = dead >= totalPerRole;
          return (
            <button
              key={role}
              type="button"
              className={`tracker-pill${allDead ? " is-exhausted" : dead > 0 ? " has-dead" : ""}`}
              style={{ "--role-color": roleColor(role) } as CSSProperties}
              onClick={() => onInspectRole(role)}
              title={
                lang === "th"
                  ? `${ROLES[role].name}: เปิดเผยแล้ว ${dead}/${totalPerRole} ใบ (แตะเพื่อดูรายละเอียด)`
                  : `${ROLES[role].name}: ${dead}/${totalPerRole} revealed (tap to inspect)`
              }
            >
              <RoleInsignia role={role} />
              <span className="tracker-pill__name">{ROLES[role].name}</span>
              <b>{dead}/{totalPerRole}</b>
            </button>
          );
        })}
      </div>
    </div>
  );
}
