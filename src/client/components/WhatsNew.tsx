import { version } from "../../../package.json";
import { useState } from "react";
import type { Lang } from "../../shared/engine";
import { ModalDialog } from "./ModalDialog";

export function WhatsNew({ lang }: { lang: Lang }) {
  const [open, setOpen] = useState(false);
  const th = lang === "th";
  const title = th ? "มีอะไรใหม่" : "What's new";
  const close = () => setOpen(false);

  return (
    <>
      <button type="button" className="text-button" aria-haspopup="dialog" onClick={() => setOpen(true)}>{title}</button>
      {open && (
        <ModalDialog className="card-dialog-modal" labelledBy="whats-new-title" onDismiss={close}>
          <header className="profile-modal__head"><h2 id="whats-new-title">{title} · v{version}</h2></header>
          <ul style={{ paddingInlineStart: "1.25em", lineHeight: 1.65 }}>
            <li>{th ? "ดูได้ว่าใครจะเล่นต่อ และแตะรูปผู้เล่นเพื่อดูประวัติการเล่นของคนนั้นในเกมนี้" : "See who plays next and select a player’s avatar to review their actions in this match."}</li>
            <li>{th ? "ตัวละครทั้ง 6 มีตราทองประจำตัวแบบใหม่บนไพ่ หน้าขยาย และคู่มือ" : "All six roles have new gold emblems on cards, in the card viewer, and in the role reference."}</li>
            <li>{th ? "ปรับภาพ Inquisitor หลังไพ่ ไพ่ฝ่าย Loyalist และ Reformist รวมถึงไอคอนเกมให้เข้าชุดกัน" : "See the new Inquisitor portrait, card back, Loyalist and Reformist artwork, and game icon."}</li>
          </ul>
          <p>{th ? "กติกาและความสามารถของตัวละครยังเหมือนเดิม" : "Rules and role abilities are unchanged."}</p>
          <footer className="profile-modal__foot">
            <button type="button" className="button button--primary" onClick={close}>{th ? "ปิด" : "Close"}</button>
          </footer>
        </ModalDialog>
      )}
    </>
  );
}
