import type { CSSProperties } from "react";
import { X } from "lucide-react";
import { ROLES, type Lang, type RoleId } from "../../shared/engine";
import { RoleCard, RoleInsignia } from "./RoleCard";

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

export function CardInspectModal({
  role,
  lang,
  reformation,
  reduceMotion,
  inspectLabel,
  closeLabel,
  onClose,
}: {
  role: RoleId;
  lang: Lang;
  reformation: boolean;
  reduceMotion: boolean;
  inspectLabel: string;
  closeLabel: string;
  onClose: () => void;
}) {
  const specs = getRoleSpecs(role, lang, reformation);
  const info = ROLES[role];

  return (
    <div
      className="turn-modal-backdrop turn-modal-backdrop--top is-entering"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="card-dialog-modal is-entering"
        role="dialog"
        aria-modal="true"
        aria-labelledby="card-inspect-title"
        style={{ "--role-color": info.color } as CSSProperties}
      >
        <button type="button" className="card-viewer__close" onClick={onClose} aria-label={closeLabel}>
          <X size={20} />
        </button>

        <div className="card-viewer__layout">
          <div className={`card-viewer__portrait${reduceMotion ? "" : " is-flip-in"}`}>
            <RoleCard role={role} lang={lang} artworkOnly reduceMotion={reduceMotion} />
          </div>

          <section className="card-viewer__details">
            <div className="card-viewer__head">
              <p className="eyebrow">{inspectLabel}</p>
              <span className="card-viewer__tag">{specs.tag}</span>
            </div>

            <div className="card-viewer__title-row">
              <span className="card-viewer__emblem" aria-hidden="true">
                <RoleInsignia role={role} />
              </span>
              <h2 id="card-inspect-title">{info.name}</h2>
            </div>

            <dl className="card-viewer__specs">
              <div className="card-viewer__spec">
                <dt>{lang === "th" ? "ความสามารถ" : "Action"}</dt>
                <dd>{specs.action}</dd>
              </div>
              <div className="card-viewer__spec">
                <dt>{lang === "th" ? "ป้องกันได้" : "Blocks"}</dt>
                <dd>{specs.blocks}</dd>
              </div>
              <div className="card-viewer__spec">
                <dt>{lang === "th" ? "ถูกบล็อกโดย" : "Blocked by"}</dt>
                <dd>{specs.counteredBy}</dd>
              </div>
            </dl>

            <p className="card-viewer__note">{specs.note}</p>

            {!reduceMotion && (
              <p className="tilt-status">
                {lang === "th" ? "เลื่อนเมาส์บนไพ่เพื่อเอียงดูประกายฟอยล์" : "Hover across the card to tilt its foil sheen."}
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
