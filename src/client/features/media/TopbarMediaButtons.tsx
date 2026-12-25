import { Mic, MicOff, Video, VideoOff } from "lucide-react";
import { m } from "../../../paraglide/messages";
import { useAppView } from "../../app/appView";

/** Camera and microphone for the in-game topbar. Screens under 1181px use the ones in MediaStrip instead. */
export function TopbarMediaButtons() {
  const { roomId, isSpectator, livekitEnabled, media, handleToggleCamera, handleToggleMic, t } = useAppView();
  if (!roomId || isSpectator) return null;
  const cameraLabel = t(media.videoOn ? "cameraOn" : "cameraOff");
  const micLabel = t(media.audioOn ? "micOn" : "micOff");
  const unavailable = livekitEnabled ? null : m["media.hint_configure_livekit"]();
  return (
    <div className="topbar__media" role="group" aria-label={t("mediaTitle")}>
      <button type="button" className={`icon-button${media.videoOn ? " is-live" : ""}`} aria-label={cameraLabel} data-tooltip={unavailable ?? cameraLabel}
        disabled={!livekitEnabled || media.busyVideo} onClick={() => void handleToggleCamera()}>
        {media.videoOn ? <Video size={18} /> : <VideoOff size={18} />}
      </button>
      <button type="button" className={`icon-button${media.audioOn ? " is-live" : ""}`} aria-label={micLabel} data-tooltip={unavailable ?? micLabel}
        disabled={!livekitEnabled || media.busyAudio} onClick={() => void handleToggleMic()}>
        {media.audioOn ? <Mic size={18} /> : <MicOff size={18} />}
      </button>
    </div>
  );
}
