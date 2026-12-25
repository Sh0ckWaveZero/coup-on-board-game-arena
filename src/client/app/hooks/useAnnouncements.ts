import { m } from "../../../paraglide/messages";
import { useTopModal } from "../../components/useModalDialog";
import { useAppView } from "../appView";

/** What screen readers should hear right now. Empty strings keep a region silent. */
export function useAnnouncements() {
  const { toast, joinRequests, seatReactions, myId, game, rosterPlayers, t } = useAppView();
  const { dialog } = useTopModal();
  const latest = Object.entries(seatReactions)
    .filter(([id]) => id !== myId)
    .reduce<[string, { id: number; emoji: string }] | null>((a, b) => (a && a[1].id > b[1].id ? a : b), null);
  const sender = latest && (game?.players ?? rosterPlayers).find((player) => player.id === latest[0]);
  const request = joinRequests.at(-1);
  // A repeated message must still change the text, or screen readers stay silent.
  const spoken = toast ? toast.text + (toast.id % 2 ? "\u00A0" : "") : "";
  return {
    notice: toast && !toast.isError ? spoken : "",
    error: toast?.isError ? spoken : "",
    joinRequest: request ? `${request.name} ${t("joinAsks")}` : "",
    reaction: latest && sender ? m["app.player_reacted"]({ name: sender.name, emoji: latest[1].emoji }) : "",
    /** The screen's own copy of the message is covered while a modal is open. */
    toastCovered: Boolean(dialog && toast),
  };
}
