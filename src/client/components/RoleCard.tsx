import { memo, type CSSProperties, type PointerEvent } from "react";
import { Info } from "lucide-react";
import { ROLES, type FactionId, type Lang, type RoleId } from "../../shared/engine";
import { applyHoloAtPoint, clearHoloTilt } from "../gyro";
import { roleColor } from "../theme";
import { Reserve3D } from "./Reserve3D";
import { m } from "../../paraglide/messages";

const emblemPositions: Record<RoleId, string> = {
  duke: "0% 0%",
  assassin: "50% 0%",
  captain: "100% 0%",
  ambassador: "0% 100%",
  contessa: "50% 100%",
  inquisitor: "100% 100%",
};

export function RoleInsignia({ role }: { role: RoleId }) {
  return <span aria-hidden="true" className="role-insignia" style={{ backgroundImage: "url(assets/role-emblems.webp)", backgroundPosition: emblemPositions[role] }} />;
}

export function FactionCard({ faction, lang }: { faction: FactionId; lang: Lang }) {
  const reformist = faction === "reformist";
  const accessibleLabel = reformist ? m["role_card.faction_reformist"]() : m["role_card.faction_loyalist"]();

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
              loading="lazy"
              decoding="async"
            />
          </div>
        ))}
      </div>
    </div>
  );
}

export function TreasuryReserveCard({
  coins,
  lang,
  reduceMotion = false,
  active = true,
}: {
  coins: number | null;
  lang: Lang;
  reduceMotion?: boolean;
  active?: boolean;
}) {
  const label = m["role_card.treasury_reserve"]();
  const amount = m["role_card.coins"]({ coins: coins ?? 0 });
  return (
    <div
      data-treasury-reserve={coins === null ? undefined : true}
      data-reserve-empty={coins === 0 ? "true" : undefined}
      className="table-board__reserve treasury-reserve-card"
      role="img"
      aria-label={coins === null ? label : `${label}: ${amount}`}
      title={coins === null ? label : `${label}: ${amount}`}
    >
      <Reserve3D
        className="treasury-reserve-card__art"
        coins={coins}
        reduceMotion={reduceMotion}
        active={active}
      />
      <span className="treasury-reserve-card__copy">
        <small>{label}</small>
        {coins !== null && <strong>{coins}</strong>}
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

function inspectionProps(role: RoleId, lang: Lang, imageOnly: boolean, revealed: boolean, inspect?: (role: RoleId) => void) {
  if (!inspect) return {};
  const status = m["role_card.revealed"]();
  const name = ROLES[role].name;
  return {
    type: "button" as const,
    "aria-label": imageOnly ? (revealed ? `${name} · ${status}` : name) : undefined,
    onClick: () => inspect(role),
  };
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

  const Card = onInspect ? "button" : "div";
  return (
    <Card
      {...inspectionProps(role, lang, micro || artworkOnly, revealed, onInspect)}
      className={`role-card holo-card role--${role}${compact ? " role-card--compact" : ""}${micro ? " role-card--micro" : ""}${revealed ? " role-card--revealed" : ""}${showAbility ? "" : " role-card--bare"}`}
      style={{ "--role-color": roleColor(role) } as CSSProperties}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={handleLeave}
      onPointerCancel={handleLeave}
      onPointerLeave={handleLeave}
    >
      <div className="role-card__art">
        <img className="role-card__portrait" src={`assets/cards/${portrait}`} alt="" aria-hidden="true" draggable={false} loading="lazy" decoding="async" />
        <span className="role-card__stamp" aria-hidden="true">
          <RoleInsignia role={role} />
        </span>
        {revealed && <span className="role-card__revealed-mark" aria-hidden="true">✕</span>}
        <span className="holo-sheen" aria-hidden="true" />
        <span className="holo-glare" aria-hidden="true" />
      </div>
      {!micro && !artworkOnly && (
        <div className="role-card__copy">
          <p className="role-card__title">{info.name}{onInspect && !showAbility && <Info size={14} aria-hidden="true" />}</p>
          {showAbility && <p className="role-card__ability">{ability}</p>}
        </div>
      )}
    </Card>
  );
});
