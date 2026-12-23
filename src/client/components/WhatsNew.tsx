import { version } from "../../../package.json";
import { useState } from "react";
import { m } from "../../paraglide/messages";
import { ModalDialog } from "./ModalDialog";

export function WhatsNew() {
  const [open, setOpen] = useState(false);
  const title = m["whats_new.title"]();
  const close = () => setOpen(false);

  return (
    <>
      <button type="button" className="text-button" aria-haspopup="dialog" onClick={() => setOpen(true)}>{title}</button>
      {open && (
        <ModalDialog className="card-dialog-modal" labelledBy="whats-new-title" onDismiss={close}>
          <header className="profile-modal__head"><h2 id="whats-new-title">{title} · v{version}</h2></header>
          <ul style={{ paddingInlineStart: "1.25em", lineHeight: 1.65, textAlign: "start" }}>
            <li>{m["whats_new.answers"]()}</li>
            <li>{m["whats_new.mobile"]()}</li>
            <li>{m["whats_new.artwork"]()}</li>
            <li>{m["whats_new.draw"]()}</li>
            <li>{m["whats_new.access"]()}</li>
          </ul>
          <p style={{ textAlign: "start" }}>{m["whats_new.rule_change"]()}</p>
          <footer className="profile-modal__foot">
            <button type="button" className="button button--primary" onClick={close}>{m["whats_new.close"]()}</button>
          </footer>
        </ModalDialog>
      )}
    </>
  );
}
