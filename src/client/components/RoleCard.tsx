import { memo, type CSSProperties, type PointerEvent } from "react";
import { ROLES, type FactionId, type Lang, type RoleId } from "../../shared/engine";
import { applyHoloAtPoint, clearHoloTilt } from "../gyro";
import { roleColor } from "../theme";

export function RoleInsignia({ role }: { role: RoleId }) {
  const paths: Record<RoleId, React.ReactNode> = {
    duke: (
      <>
        <path d="M18 5 22 13 31 14 24 20 26 29 18 24 10 29 12 20 5 14 14 13Z" />
        <circle cx="18" cy="18" r="13" />
      </>
    ),
    assassin: (
      <>
        <path d="M18 4 21 14 31 18 21 21 18 32 14 21 4 18 14 14Z" />
        <path d="m12 24 12-12" />
      </>
    ),
    captain: (
      <>
        <circle cx="18" cy="18" r="13" />
        <path d="M6 18h24M18 6v24m-8-8 8-8 8 8" />
      </>
    ),
    ambassador: (
      <>
        <path d="m18 4 13 14-13 14L5 18Z" />
        <path d="M12 18h12M18 12v12" />
        <circle cx="18" cy="18" r="5" />
      </>
    ),
    inquisitor: (
      <>
        <path d="M18 5v26M8 13h20M12 29h12" />
        <path d="M11 19q7-6 14 0-7 6-14 0Z" />
        <circle cx="18" cy="19" r="2.2" />
      </>
    ),
    contessa: (
      <>
        <path d="M7 8h22v18H7z" />
        <path d="M18 8v18M11 12l7 5 7-5" />
      </>
    ),
  };
  return (
    <svg viewBox="0 0 36 36" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
        {paths[role]}
      </g>
    </svg>
  );
}

export function FactionCard({ faction, lang }: { faction: FactionId; lang: Lang }) {
  const reformist = faction === "reformist";
  const label = reformist ? "Reformist" : "Loyalist";
  const accessibleLabel = lang === "th"
    ? (reformist ? "การ์ดฝ่ายปฏิรูป" : "การ์ดฝ่ายผู้ภักดี")
    : `${label} faction card`;

  return (
    <div
      className={`faction-card faction-card--${faction}`}
      role="img"
      aria-label={accessibleLabel}
      title={accessibleLabel}
    >
      <div className="faction-card__inner" aria-hidden="true">
        {(["loyalist", "reformist"] as FactionId[]).map((side) => (
          <div key={side} className={`faction-card__face faction-card__face--${side}`}>
            <img
              className="faction-card__art"
              src={`assets/cards/${side}-faction.webp`}
              alt=""
              aria-hidden="true"
              draggable={false}
              decoding="async"
            />
          </div>
        ))}
      </div>
    </div>
  );
}

export function TreasuryReserveCard({ coins, lang }: { coins: number; lang: Lang }) {
  const label = lang === "th" ? "คลังกลาง" : "Treasury Reserve";
  const amount = lang === "th" ? `${coins} เหรียญ` : `${coins} coins`;
  return (
    <div
      data-treasury-reserve
      className="table-board__reserve treasury-reserve-card"
      role="img"
      aria-label={`${label}: ${amount}`}
      title={`${label}: ${amount}`}
    >
      <svg className="treasury-reserve-card__art" viewBox="0 0 48 48" aria-hidden="true">
        <ellipse cx="24" cy="34" rx="15" ry="6" />
        <path d="M9 27v7c0 3.4 6.7 6 15 6s15-2.6 15-6v-7" />
        <ellipse cx="24" cy="27" rx="15" ry="6" />
        <path d="M13 18v6c0 2.8 4.9 5 11 5s11-2.2 11-5v-6" />
        <ellipse cx="24" cy="18" rx="11" ry="5" />
        <path d="M24 15v6m-3-4c0-1 1.2-1.5 3-1.5s3 .5 3 1.5-1 1.5-3 1.5-3 .5-3 1.5 1.2 1.5 3 1.5 3-.5 3-1.5" />
      </svg>
      <span className="treasury-reserve-card__copy">
        <small>{label}</small>
        <strong>{coins}</strong>
      </span>
    </div>
  );
}

export function CardBack({ tiny = false, label = "Hidden" }: { tiny?: boolean; label?: string }) {
  return (
    <div className={`card-back${tiny ? " card-back--tiny" : ""}`} role="img" aria-label={label}>
      <img className="card-back__art" src="assets/cards/card-back-coup-reformation-v2.webp" alt="" aria-hidden="true" decoding="async" />
    </div>
  );
}

export function holoPointerMove(event: PointerEvent<HTMLElement>, disabled = false, blockTouch = false) {
  if (disabled) return;
  if (blockTouch && event.pointerType === "touch") return;
  const el = event.currentTarget;
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  applyHoloAtPoint(el, (event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height, true);
}

export function holoPointerLeave(event: PointerEvent<HTMLElement>) {
  clearHoloTilt(event.currentTarget);
}

export const RoleCard = memo(function RoleCard({
  role,
  lang,
  compact = false,
  micro = false,
  artworkOnly = false,
  revealed = false,
  showAbility = true,
  reduceMotion = false,
  onInspect,
}: {
  role: RoleId;
  lang: Lang;
  compact?: boolean;
  micro?: boolean;
  artworkOnly?: boolean;
  revealed?: boolean;
  showAbility?: boolean;
  reduceMotion?: boolean;
  onInspect?: (role: RoleId) => void;
}) {
  const info = ROLES[role];
  const ability = lang === "th" ? info.abilityTh : info.ability;
  const portrait = role === "inquisitor" ? "inquisitor-reformation.webp" : `${role}.webp`;

  const handleMove = (event: PointerEvent<HTMLElement>) => {
    holoPointerMove(event, reduceMotion || revealed || micro, false);
  };

  const handleDown = (event: PointerEvent<HTMLElement>) => {
    const disabled = reduceMotion || revealed || micro;
    if (disabled) return;
    if (!onInspect && event.pointerType === "touch") {
      try { event.currentTarget.setPointerCapture(event.pointerId); } catch {}
    }
    holoPointerMove(event, false, false);
  };

  const handleLeave = (event: PointerEvent<HTMLElement>) => {
    holoPointerLeave(event);
  };

  return (
    <article
      className={`role-card holo-card role--${role}${compact ? " role-card--compact" : ""}${micro ? " role-card--micro" : ""}${revealed ? " role-card--revealed" : ""}`}
      style={{ "--role-color": roleColor(role) } as CSSProperties}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={handleLeave}
      onPointerCancel={handleLeave}
      onPointerLeave={handleLeave}
      onClick={onInspect ? () => onInspect(role) : undefined}
      role={onInspect ? "button" : undefined}
      tabIndex={onInspect ? 0 : undefined}
      onKeyDown={onInspect ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onInspect(role); } } : undefined}
    >
      <div className="role-card__art">
        <img className="role-card__portrait" src={`assets/cards/${portrait}`} alt="" aria-hidden="true" decoding="async" />
        <span className="role-card__stamp" aria-hidden="true">
          <RoleInsignia role={role} />
        </span>
        {revealed && <span className="role-card__revealed-mark" aria-hidden="true">✕</span>}
        <span className="holo-sheen" aria-hidden="true" />
        <span className="holo-glare" aria-hidden="true" />
      </div>
      {!micro && !artworkOnly && (
        <div className="role-card__copy">
          <p className="role-card__title">{info.name}</p>
          {showAbility && <p className="role-card__ability">{ability}</p>}
        </div>
      )}
    </article>
  );
});
