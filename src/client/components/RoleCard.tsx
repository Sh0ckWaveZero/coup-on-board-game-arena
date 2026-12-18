import type { CSSProperties, PointerEvent } from "react";
import { ROLES, type Lang, type RoleId } from "../../shared/engine";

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

export function CardBack({ tiny = false, label = "Hidden" }: { tiny?: boolean; label?: string }) {
  return (
    <div className={`card-back${tiny ? " card-back--tiny" : ""}`} role="img" aria-label={label}>
      <svg viewBox="0 0 120 170" aria-hidden="true">
        <defs>
          <linearGradient id="back-silver" x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#f0f2ef" />
            <stop offset=".5" stopColor="#aeb5b5" />
            <stop offset="1" stopColor="#f8f7f1" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="116" height="166" rx="7" fill="url(#back-silver)" />
        <rect x="7" y="7" width="106" height="156" rx="4" fill="#d9dddc" stroke="#556169" strokeWidth="1" />
        <path d="m60 35 27 27v46l-27 27-27-27V62Z" fill="#c9d0cf" stroke="#59666c" strokeWidth="1.4" />
        <circle cx="60" cy="85" r="18" fill="#b7c0c0" stroke="#4d5a61" />
        <circle cx="60" cy="85" r="12" fill="none" stroke="#69777d" />
        <ellipse cx="60" cy="85" rx="27" ry="9" fill="none" stroke="#637179" transform="rotate(-34 60 85)" />
        <circle cx="60" cy="85" r="3" fill="#4d5a61" />
      </svg>
    </div>
  );
}

export function RoleCard({
  role,
  lang,
  compact = false,
  micro = false,
  revealed = false,
  showAbility = true,
  reduceMotion = false,
  onInspect,
}: {
  role: RoleId;
  lang: Lang;
  compact?: boolean;
  micro?: boolean;
  revealed?: boolean;
  showAbility?: boolean;
  reduceMotion?: boolean;
  onInspect?: (role: RoleId) => void;
}) {
  const info = ROLES[role];
  const ability = lang === "th" ? info.abilityTh : info.ability;

  const handleMove = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType === "touch" || reduceMotion || revealed || micro) return;
    const el = event.currentTarget;
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    el.style.setProperty("--pointer-x", `${(x * 100).toFixed(1)}%`);
    el.style.setProperty("--pointer-y", `${(y * 100).toFixed(1)}%`);
    el.style.setProperty("--tilt-x", `${((0.5 - y) * 9).toFixed(2)}deg`);
    el.style.setProperty("--tilt-y", `${((x - 0.5) * 12).toFixed(2)}deg`);
    el.classList.add("is-tilting");
  };

  const handleLeave = (event: PointerEvent<HTMLElement>) => {
    const el = event.currentTarget;
    el.classList.remove("is-tilting");
    el.style.removeProperty("--tilt-x");
    el.style.removeProperty("--tilt-y");
    el.style.removeProperty("--pointer-x");
    el.style.removeProperty("--pointer-y");
  };

  return (
    <article
      className={`role-card holo-card role--${role}${compact ? " role-card--compact" : ""}${micro ? " role-card--micro" : ""}${revealed ? " role-card--revealed" : ""}`}
      style={{ "--role-color": info.color } as CSSProperties}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      onClick={onInspect ? () => onInspect(role) : undefined}
      role={onInspect ? "button" : undefined}
      tabIndex={onInspect ? 0 : undefined}
      onKeyDown={onInspect ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onInspect(role); } } : undefined}
    >
      <div className="role-card__art">
        <img className="role-card__portrait" src={`assets/cards/${role}.webp`} alt="" aria-hidden="true" decoding="async" />
        <span className="role-card__stamp" aria-hidden="true">
          <RoleInsignia role={role} />
        </span>
        <span className="holo-sheen" aria-hidden="true" />
      </div>
      {!micro && (
        <div className="role-card__copy">
          <p className="role-card__title">{info.name}</p>
          {showAbility && <p className="role-card__ability">{ability}</p>}
        </div>
      )}
    </article>
  );
}
