import { X } from "lucide-react";
import { m } from "../../paraglide/messages";
import { useAppView } from "../app/appView";
import { useToastDismiss } from "./useToastDismiss";

/** The current message where the screen shows it. Announcements reads it out, so this carries no live role. */
export function ToastMessage() {
  const { toast } = useAppView();
  const dismiss = useToastDismiss();
  if (!toast) return null;
  if (!toast.isError) return <p className="inline-notice">{toast.text}</p>;
  return (
    <p className="inline-error">
      {toast.text}{" "}
      <button type="button" className="toast-dismiss" aria-label={m["app.dismiss_message"]()} onClick={dismiss}>
        <X size={14} aria-hidden="true" />
      </button>
    </p>
  );
}
