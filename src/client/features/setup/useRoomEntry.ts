import { m } from "../../../paraglide/messages";
import { useAppView } from "../../app/appView";
import { useFieldError } from "./useFieldError";

/** The ways into an existing room besides the form's own submit button. */
export function useRoomEntry() {
  const { name, roomCodeInput, setRoomCodeInput, connectRoom, showToast, t } = useAppView();
  const { flag: flagField, clear: clearField } = useFieldError();
  const spectate = (roomCode: string) => {
    connectRoom("spectate", { name: name.trim().slice(0, 22) || m["app.spectator_default_name"](), roomCode });
  };
  const spectateByCode = () => {
    const code = roomCodeInput.trim().toUpperCase();
    if (!code) {
      flagField("roomCode", t("joinError"));
      return showToast(t("joinError"));
    }
    spectate(code);
  };
  const joinPublic = (roomCode: string) => {
    const cleanName = name.trim().slice(0, 22);
    if (!cleanName) {
      setRoomCodeInput(roomCode);
      clearField("roomCode");
      flagField("playerName", t("namePlaceholder"));
      return showToast(t("namePlaceholder"));
    }
    connectRoom("join", { name: cleanName, roomCode });
  };
  return { spectate, spectateByCode, joinPublic };
}
