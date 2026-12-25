import { version } from "../../../../package.json";
import { X } from "lucide-react";
import { m } from "../../../paraglide/messages";
import { ModalDialog } from "../../components/ModalDialog";
import { useReleaseDialog } from "./useReleaseDialog";

type Copy = () => string;
type Release = { version: string; items: Copy[]; note: Copy };

/** Every release, newest first. Add the next one at the top when the version is bumped. */
export const RELEASES: Release[] = [
  {
    version: "0.5.0",
    items: [m["whats_new.v050_effects"], m["whats_new.v050_aimed"], m["whats_new.v050_crests"], m["whats_new.v050_screens"], m["whats_new.v050_forms"], m["whats_new.v050_chat"]],
    note: m["whats_new.v050_note"],
  },
  {
    version: "0.4.0",
    items: [m["whats_new.v040_shuffle"], m["whats_new.v040_choose"], m["whats_new.v040_sound"], m["whats_new.v040_mobile"], m["whats_new.v040_join"]],
    note: m["whats_new.v040_note"],
  },
  {
    version: "0.3.0",
    items: [m["whats_new.v030_bluff"], m["whats_new.v030_steal"], m["whats_new.v030_replacement"], m["whats_new.v030_play_again"], m["whats_new.v030_header"]],
    note: m["whats_new.v030_note"],
  },
  {
    version: "0.2.0",
    items: [m["whats_new.v020_answers"], m["whats_new.v020_mobile"], m["whats_new.v020_artwork"], m["whats_new.v020_draw"], m["whats_new.v020_access"]],
    note: m["whats_new.v020_note"],
  },
  {
    version: "0.1.0",
    items: [m["whats_new.v010_history"], m["whats_new.v010_emblems"], m["whats_new.v010_artwork"]],
    note: m["whats_new.v010_note"],
  },
];

export function WhatsNew() {
  const { open, shown, setShown, openDialog, close } = useReleaseDialog(version);
  const title = m["whats_new.title"]();
  const release = RELEASES.find((entry) => entry.version === shown) ?? RELEASES[0];

  return (
    <>
      <button type="button" className="text-button" aria-haspopup="dialog" onClick={openDialog}>{title}</button>
      {open && (
        <ModalDialog className="card-dialog-modal" labelledBy="whats-new-title" onDismiss={close}>
          <button type="button" className="card-viewer__close" onClick={close} aria-label={m["whats_new.close"]()}><X size={20} /></button>
          <header className="profile-modal__head"><h2 id="whats-new-title">{title} · v{release.version}</h2></header>
          <div className="whats-new-versions" role="group" aria-label={m["whats_new.versions"]()}>
            {RELEASES.map((entry) => (
              <button key={entry.version} type="button" aria-pressed={entry.version === release.version} onClick={() => setShown(entry.version)}>
                v{entry.version}
                {entry.version === version && <small>{m["whats_new.latest"]()}</small>}
              </button>
            ))}
          </div>
          <ul className="whats-new-items">
            {release.items.map((item) => item()).map((text) => <li key={text}>{text}</li>)}
          </ul>
          <p className="whats-new-note">{release.note()}</p>
          <footer className="profile-modal__foot">
            <button type="button" className="button button--primary" onClick={close}>{m["whats_new.close"]()}</button>
          </footer>
        </ModalDialog>
      )}
    </>
  );
}
