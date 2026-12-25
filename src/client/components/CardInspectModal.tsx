import type { CSSProperties, RefObject } from "react";
import { ChevronLeft, ChevronRight, Smartphone, X } from "lucide-react";
import { ROLES, type Lang, type RoleId } from "../../shared/engine";
import { ModalDialog } from "./ModalDialog";
import { useCardInspect } from "./useCardInspect";
import { RoleCard, RoleInsignia } from "./RoleCard";
import { roleColor } from "../lib/theme";
import { m } from "../../paraglide/messages";

interface RoleSpecText {
  tag: string;
  action: string;
  blocks: string;
  counteredBy: string;
  note: string;
}

function getRoleSpecs(role: RoleId, lang: Lang, reformation: boolean): RoleSpecText {
  const stealBlockers = reformation ? "Captain, Inquisitor" : "Captain, Ambassador";

  switch (role) {
    case "duke":
      return {
        tag: m["inspect.duke_tag"](),
        action: m["inspect.duke_action"](),
        blocks: m["inspect.duke_blocks"](),
        counteredBy: m["inspect.challenge_only"](),
        note: reformation ? m["inspect.duke_note_reformation"]() : m["inspect.duke_note"](),
      };
    case "assassin":
      return {
        tag: m["inspect.assassin_tag"](),
        action: m["inspect.assassin_action"](),
        blocks: m["inspect.assassin_blocks"](),
        counteredBy: "Contessa",
        note: m["inspect.assassin_note"](),
      };
    case "captain":
      return {
        tag: m["inspect.captain_tag"](),
        action: m["inspect.captain_action"](),
        blocks: m["inspect.blocks_steal"](),
        counteredBy: stealBlockers,
        note: m["inspect.captain_note"](),
      };
    case "ambassador":
      return {
        tag: m["inspect.ambassador_tag"](),
        action: m["inspect.ambassador_action"](),
        blocks: m["inspect.blocks_steal"](),
        counteredBy: m["inspect.challenge_only"](),
        note: m["inspect.ambassador_note"](),
      };
    case "inquisitor":
      return {
        tag: m["inspect.inquisitor_tag"](),
        action: m["inspect.inquisitor_action"](),
        blocks: m["inspect.blocks_steal"](),
        counteredBy: m["inspect.challenge_only"](),
        note: m["inspect.inquisitor_note"](),
      };
    case "contessa":
      return {
        tag: m["inspect.contessa_tag"](),
        action: m["inspect.contessa_action"](),
        blocks: m["inspect.contessa_blocks"](),
        counteredBy: "—",
        note: m["inspect.contessa_note"](),
      };
  }
}

function CardPortrait({
  role,
  lang,
  reduceMotion,
  portraitRef,
  pointerDraggingRef,
}: {
  role: RoleId;
  lang: Lang;
  reduceMotion: boolean;
  portraitRef: RefObject<HTMLDivElement | null>;
  pointerDraggingRef: RefObject<boolean>;
}) {
  const stopDragging = () => { pointerDraggingRef.current = false; };
  return (
    <div
      ref={portraitRef}
      className={`card-viewer__portrait${reduceMotion ? "" : " is-flip-in"}`}
      onPointerDown={() => { pointerDraggingRef.current = true; }}
      onPointerUp={stopDragging}
      onPointerCancel={stopDragging}
      onPointerLeave={stopDragging}
    >
      <RoleCard role={role} lang={lang} artworkOnly reduceMotion={reduceMotion} />
    </div>
  );
}

function RoleNavigation({
  roles,
  roleIdx,
  lang,
  onSelectRole,
}: {
  roles: readonly RoleId[];
  roleIdx: number;
  lang: Lang;
  onSelectRole: (role: RoleId) => void;
}) {
  return (
    <div className="card-viewer__nav">
      <button type="button" className="button button--quiet" onClick={() => onSelectRole(roles[(roleIdx - 1 + roles.length) % roles.length])}>
        <ChevronLeft size={15} /> {m["inspect.prev"]()}
      </button>
      <span>{roleIdx + 1} / {roles.length}</span>
      <button type="button" className="button button--quiet" onClick={() => onSelectRole(roles[(roleIdx + 1) % roles.length])}>
        {m["inspect.next"]()} <ChevronRight size={15} />
      </button>
    </div>
  );
}

function CardInspectDetails({
  role,
  lang,
  specs,
  showGyroUnlock,
  reduceMotion,
  roles,
  roleIdx,
  onSelectRole,
  inspectLabel,
  onUnlockGyro,
}: {
  role: RoleId;
  lang: Lang;
  specs: RoleSpecText;
  showGyroUnlock: boolean;
  reduceMotion: boolean;
  roles?: readonly RoleId[];
  roleIdx: number;
  onSelectRole?: (role: RoleId) => void;
  inspectLabel: string;
  onUnlockGyro: () => void;
}) {
  const info = ROLES[role];
  const canSwitchRoles = Boolean(roles && roles.length > 1 && onSelectRole && roleIdx >= 0);
  return (
    <section className="card-viewer__details">
      <div className="card-viewer__head">
        <p className="eyebrow">{inspectLabel}</p>
        <span className="card-viewer__tag">{specs.tag}</span>
      </div>
      <div className="card-viewer__title-row">
        <span className="card-viewer__emblem" aria-hidden="true"><RoleInsignia role={role} /></span>
        <h2 id="card-inspect-title">{info.name}</h2>
      </div>
      <dl className="card-viewer__specs">
        <div className="card-viewer__spec"><dt>{m["inspect.spec_action"]()}</dt><dd>{specs.action}</dd></div>
        <div className="card-viewer__spec"><dt>{m["inspect.spec_blocks"]()}</dt><dd>{specs.blocks}</dd></div>
        <div className="card-viewer__spec"><dt>{m["inspect.spec_blocked_by"]()}</dt><dd>{specs.counteredBy}</dd></div>
      </dl>
      <p className="card-viewer__note">{specs.note}</p>
      {showGyroUnlock && (
        <button type="button" className="gyro-pill" onClick={onUnlockGyro}>
          <Smartphone size={14} />
          {m["inspect.enable_gyro"]()}
        </button>
      )}
      {!reduceMotion && (
        <p className="tilt-status">
          {m["inspect.foil_hint"]()}
        </p>
      )}
      {canSwitchRoles && roles && onSelectRole && (
        <RoleNavigation roles={roles} roleIdx={roleIdx} lang={lang} onSelectRole={onSelectRole} />
      )}
    </section>
  );
}

export function CardInspectModal({
  role,
  roles,
  lang,
  reformation,
  reduceMotion,
  gyroEnabled = true,
  gyroGranted: parentGyroGranted,
  onGyroReady,
  onSelectRole,
  inspectLabel,
  closeLabel,
  onClose,
}: {
  role: RoleId;
  roles?: readonly RoleId[];
  lang: Lang;
  reformation: boolean;
  reduceMotion: boolean;
  gyroEnabled?: boolean;
  gyroGranted?: boolean;
  onGyroReady?: () => void;
  onSelectRole?: (role: RoleId) => void;
  inspectLabel: string;
  closeLabel: string;
  onClose: () => void;
}) {
  const specs = getRoleSpecs(role, lang, reformation);
  const { roleIdx, portraitRef, pointerDraggingRef, showGyroUnlock, unlockGyro } = useCardInspect({
    role, roles, reduceMotion, gyroEnabled, parentGyroGranted, onGyroReady, onSelectRole,
  });

  return (
    <ModalDialog
      className="card-dialog-modal is-entering"
      labelledBy="card-inspect-title"
      layer="top"
      onDismiss={onClose}
      style={{ "--role-color": roleColor(role) } as CSSProperties}
    >
      <button type="button" className="card-viewer__close" onClick={onClose} aria-label={closeLabel}>
        <X size={20} />
      </button>
      <div className="card-viewer__layout">
        <CardPortrait role={role} lang={lang} reduceMotion={reduceMotion} portraitRef={portraitRef} pointerDraggingRef={pointerDraggingRef} />
        <CardInspectDetails
          role={role}
          lang={lang}
          specs={specs}
          showGyroUnlock={showGyroUnlock}
          reduceMotion={reduceMotion}
          roles={roles}
          roleIdx={roleIdx}
          onSelectRole={onSelectRole}
          inspectLabel={inspectLabel}
          onUnlockGyro={unlockGyro}
        />
        </div>
    </ModalDialog>
  );
}
