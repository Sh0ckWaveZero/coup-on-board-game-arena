import { m } from "../../../paraglide/messages";
import { useAppView } from "../../app/appView";

/** The ways into an existing room besides the form's own submit button. */
export function useRoomEntry() {
  const { name, roomCodeInput, setRoomCodeInput, connectRoom, flagField, loadingPublicRooms, fetchPublicRooms } = useAppView();
  const spectate = (roomCode: string) => {
    connectRoom("spectate", { name: name.trim().slice(0, 22) || m["app.spectator_default_name"](), roomCode });
  };
  const spectateByCode = () => {
    const code = roomCodeInput.trim().toUpperCase();
    if (!code) return flagField("roomCode");
    spectate(code);
  };
  const joinPublic = (roomCode: string) => {
    const cleanName = name.trim().slice(0, 22);
    if (!cleanName) {
      setRoomCodeInput(roomCode);
      return flagField("playerName");
    }
    connectRoom("join", { name: cleanName, roomCode });
  };
  const refreshRooms = () => {
    if (!loadingPublicRooms) void fetchPublicRooms();
  };
  return { spectate, spectateByCode, joinPublic, refreshRooms };
}
