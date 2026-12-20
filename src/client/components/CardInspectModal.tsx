import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { ChevronLeft, ChevronRight, Smartphone, X } from "lucide-react";
import { ROLES, type Lang, type RoleId } from "../../shared/engine";
import { applyHoloAtPoint, clearHoloTilt, isGyroGranted, isGyroSecure, isGyroSupported, needsGyroPermission, requestGyroPermission, subscribeGyroTilt } from "../gyro";
import { ModalDialog } from "./ModalDialog";
import { RoleCard, RoleInsignia } from "./RoleCard";
import { roleColor } from "../theme";

interface RoleSpecText {
  tag: string;
  action: string;
  blocks: string;
  counteredBy: string;
  note: string;
}

function getRoleSpecs(role: RoleId, lang: Lang, reformation: boolean): RoleSpecText {
  const th = lang === "th";
  const stealBlockers = reformation ? "Captain, Inquisitor" : "Captain, Ambassador";

  switch (role) {
    case "duke":
      return th
        ? {
            tag: "เศรษฐกิจ · ป้องกันเงินช่วยเหลือ",
            action: "เก็บภาษี (Tax) รับ 3 เหรียญจากคลังทันที",
            blocks: "เงินช่วยเหลือ (Foreign Aid +2 เหรียญ) ของคู่แข่ง",
            counteredBy: "บล็อกไม่ได้ (ท้าทายได้อย่างเดียว)",
            note: reformation
              ? "ในโหมด Reformation การกด 'ยักยอกคลังกลาง' คือการอ้างว่าไม่มี Duke ในมือ"
              : "ช่วยเร่งเหรียญขึ้น 7 เหรียญเพื่อทำ Coup ได้เร็วที่สุดในเกม",
          }
        : {
            tag: "Economy · Anti-Aid",
            action: "Tax: take 3 coins from the Treasury.",
            blocks: "Foreign Aid (+2 coins) claimed by any rival.",
            counteredBy: "Cannot be blocked (challenge only).",
            note: reformation
              ? "In Reformation mode, claiming Embezzle asserts that you do not hold a Duke."
              : "Fastest coin engine to reach a mandatory 7-coin Coup.",
          };
    case "assassin":
      return th
        ? {
            tag: "โจมตี · ลดไพ่คู่แข่ง",
            action: "จ่าย 3 เหรียญ บังคับเป้าหมายเปิดไพ่คว่ำ 1 ใบ",
            blocks: "ไม่มี (ไม่สามารถใช้บล็อกการกระทำอื่นได้)",
            counteredBy: "Contessa",
            note: "เสีย 3 เหรียญตั้งแต่ประกาศใช้ แม้โดน Contessa บล็อกจะไม่ได้เหรียญคืน",
          }
        : {
            tag: "Offense · Elimination",
            action: "Pay 3 coins to force a rival to lose 1 influence.",
            blocks: "None (cannot block other actions).",
            counteredBy: "Contessa",
            note: "The 3-coin cost is spent up front even if Contessa blocks the attempt.",
          };
    case "captain":
      return th
        ? {
            tag: "ช่วงชิง · ป้องกันการขโมย",
            action: "ขโมยเหรียญสูงสุด 2 เหรียญจากคู่แข่ง 1 คน",
            blocks: "การขโมย (Steal) ที่เล็งมาที่คุณ",
            counteredBy: stealBlockers,
            note: "หากอีกฝ่ายอ้าง Captain หรือบทบาทสายป้องกันเพื่อบล็อก คุณท้าทายกลับได้",
          }
        : {
            tag: "Larceny · Anti-Theft",
            action: "Steal up to 2 coins from a chosen rival.",
            blocks: "Steal attempts targeting you.",
            counteredBy: stealBlockers,
            note: "If the target declares a block, you may challenge their block claim.",
          };
    case "ambassador":
      return th
        ? {
            tag: "หมุนไพ่ · Classic",
            action: "จั่ว 2 ใบจากกอง แล้วเลือกสลับเก็บไพ่ได้สูงสุด 2 ใบ",
            blocks: "การขโมย (Steal) ที่เล็งมาที่คุณ",
            counteredBy: "บล็อกไม่ได้ (ท้าทายได้อย่างเดียว)",
            note: "ใช้เปลี่ยนไพ่ที่ซ้ำหรือไม่เข้าแผน พร้อมช่วยกันถูกขโมยเหรียญได้ด้วย",
          }
        : {
            tag: "Hand Control · Classic",
            action: "Draw 2 cards and keep your best combination (swap 0–2).",
            blocks: "Steal attempts targeting you.",
            counteredBy: "Cannot be blocked (challenge only).",
            note: "Lets you rotate weak cards out while doubling as theft defense.",
          };
    case "inquisitor":
      return th
        ? {
            tag: "สืบสวน · Reformation",
            action: "สลับไพ่ตัวเอง 1 ใบ หรือตรวจดูไพ่คว่ำคู่แข่ง 1 ใบแล้วสั่งเปลี่ยนได้",
            blocks: "การขโมย (Steal) ที่เล็งมาที่คุณ",
            counteredBy: "บล็อกไม่ได้ (ท้าทายได้อย่างเดียว)",
            note: "ใช้แทน Ambassador ในโหมด Reformation เหมาะสำหรับจับผิดคนที่ชอบบลัฟ",
          }
        : {
            tag: "Investigation · Reformation",
            action: "Swap 1 card with the deck, or inspect 1 rival card and force a swap or keep.",
            blocks: "Steal attempts targeting you.",
            counteredBy: "Cannot be blocked (challenge only).",
            note: "Replaces the Ambassador in Reformation mode; strong for catching bluffs.",
          };
    case "contessa":
      return th
        ? {
            tag: "ตั้งรับ · ต้านลอบสังหาร",
            action: "ไม่มีคำสั่งใช้งานตรง (ใช้เป็นไพ่ตั้งรับและบลัฟ)",
            blocks: "การลอบสังหาร (Assassinate) ที่เล็งมาที่คุณ",
            counteredBy: "—",
            note: "เป็นบทบาทเดียวที่หยุด Assassin ได้ ทำให้อีกฝ่ายกล้าท้าทายมากที่สุดใบหนึ่ง",
          }
        : {
            tag: "Defense · Anti-Assassin",
            action: "No active action (defensive and bluff role only).",
            blocks: "Assassinate attempts targeting you.",
            counteredBy: "—",
            note: "The only role that can stop Assassin, making it one of the riskiest claims to challenge.",
          };
  }
}

function useRoleKeyboardNavigation(
  roles: readonly RoleId[] | undefined,
  roleIdx: number,
  onSelectRole: ((role: RoleId) => void) | undefined,
) {
  useEffect(() => {
    if (!roles || !onSelectRole || roleIdx < 0) return;
    const onKey = (event: KeyboardEvent) => {
      const direction = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      if (!direction) return;
      event.preventDefault();
      onSelectRole(roles[(roleIdx + direction + roles.length) % roles.length]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [roles, roleIdx, onSelectRole]);
}

function useCardGyroTilt(
  portraitRef: RefObject<HTMLDivElement | null>,
  draggingRef: RefObject<boolean>,
  role: RoleId,
  reduceMotion: boolean,
  gyroEnabled: boolean,
  gyroGranted: boolean,
) {
  useEffect(() => {
    if (reduceMotion || !gyroEnabled || !gyroGranted) return;
    const card = portraitRef.current?.querySelector<HTMLElement>(".holo-card");
    const stop = subscribeGyroTilt((x, y) => {
      if (card && !draggingRef.current) applyHoloAtPoint(card, x, y, true);
    });
    return () => {
      stop();
      if (card) clearHoloTilt(card);
    };
  }, [portraitRef, draggingRef, role, reduceMotion, gyroEnabled, gyroGranted]);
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
        <ChevronLeft size={15} /> {lang === "th" ? "ใบก่อนหน้า" : "Prev"}
      </button>
      <span>{roleIdx + 1} / {roles.length}</span>
      <button type="button" className="button button--quiet" onClick={() => onSelectRole(roles[(roleIdx + 1) % roles.length])}>
        {lang === "th" ? "ใบถัดไป" : "Next"} <ChevronRight size={15} />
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
  onGyroPermission,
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
  onGyroPermission: (granted: boolean) => void;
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
        <div className="card-viewer__spec"><dt>{lang === "th" ? "ความสามารถ" : "Action"}</dt><dd>{specs.action}</dd></div>
        <div className="card-viewer__spec"><dt>{lang === "th" ? "ป้องกันได้" : "Blocks"}</dt><dd>{specs.blocks}</dd></div>
        <div className="card-viewer__spec"><dt>{lang === "th" ? "ถูกบล็อกโดย" : "Blocked by"}</dt><dd>{specs.counteredBy}</dd></div>
      </dl>
      <p className="card-viewer__note">{specs.note}</p>
      {showGyroUnlock && (
        <button type="button" className="gyro-pill" onClick={async () => onGyroPermission(await requestGyroPermission())}>
          <Smartphone size={14} />
          {lang === "th" ? "เปิด Gyroscope เอียงเครื่องดูฟอยล์" : "Enable Gyroscope foil tilt"}
        </button>
      )}
      {!reduceMotion && (
        <p className="tilt-status">
          {lang === "th" ? "เลื่อนเมาส์ ลากนิ้ว หรือเอียงมือถือเพื่อดูประกายฟอยล์" : "Hover, drag, or tilt your phone to view the foil sheen."}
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
  const portraitRef = useRef<HTMLDivElement>(null);
  const pointerDraggingRef = useRef(false);
  const [localGyroGranted, setLocalGyroGranted] = useState(() => isGyroGranted());
  const effectiveGyroGranted = Boolean(parentGyroGranted ?? localGyroGranted);
  const roleIdx = roles ? roles.indexOf(role) : -1;

  useEffect(() => {
    setLocalGyroGranted(isGyroGranted());
  }, [gyroEnabled, parentGyroGranted]);
  useRoleKeyboardNavigation(roles, roleIdx, onSelectRole);
  useCardGyroTilt(portraitRef, pointerDraggingRef, role, reduceMotion, gyroEnabled, effectiveGyroGranted);

  const showGyroUnlock = !reduceMotion && isGyroSupported() && needsGyroPermission() && !effectiveGyroGranted && isGyroSecure();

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
          onGyroPermission={(granted) => {
            setLocalGyroGranted(granted);
            if (granted) onGyroReady?.();
          }}
        />
        </div>
    </ModalDialog>
  );
}
