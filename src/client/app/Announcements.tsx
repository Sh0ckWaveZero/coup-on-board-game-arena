import { m } from "../../paraglide/messages";
import { AboveModals } from "../components/AboveModals";
import { ToastMessage } from "../components/ToastMessage";
import { useAnnouncements } from "./hooks/useAnnouncements";

/** Live regions stay mounted and empty between messages, because one that appears already filled is often not read out. */
export function Announcements() {
  const { notice, error, joinRequest, reaction, toastCovered } = useAnnouncements();
  return (
    <AboveModals className="announcements">
      <div className="visually-hidden" role="status">{notice}</div>
      <div className="visually-hidden" role="alert">{error}</div>
      <div className="visually-hidden" role="alert">{joinRequest}</div>
      <div className="visually-hidden" role="status">{reaction}</div>
      {toastCovered && <div className="announcements__toast" role="region" aria-label={m["app.message"]()}><ToastMessage /></div>}
    </AboveModals>
  );
}
