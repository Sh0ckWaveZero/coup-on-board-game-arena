import { useEffect, useRef } from "react";
import { Mic, MicOff, Video, VideoOff } from "lucide-react";
import { TEXT, type Lang } from "../../shared/engine";
import type { MediaSnapshot } from "../live-media";

export interface MediaPlayerInfo {
  id: string;
  name: string;
  connected?: boolean;
}

function StreamElement({ stream, self }: { stream: MediaStream; self: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const hasVideo = stream.getVideoTracks().some((tr) => tr.readyState === "live" && tr.enabled);

  useEffect(() => {
    if (videoRef.current && videoRef.current.srcObject !== stream) {
      videoRef.current.srcObject = stream;
      void videoRef.current.play().catch(() => {});
    }
    if (!self && audioRef.current && audioRef.current.srcObject !== stream) {
      audioRef.current.srcObject = stream;
      void audioRef.current.play().catch(() => {});
    }
  }, [stream, self, hasVideo]);

  return (
    <>
      {hasVideo && <video ref={videoRef} autoPlay playsInline muted disablePictureInPicture />}
      {!self && <audio ref={audioRef} autoPlay />}
    </>
  );
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join("").toUpperCase() || "?";
}

export function MediaStrip({
  players,
  myId,
  lang,
  livekitEnabled,
  media,
  onToggleCamera,
  onToggleMic,
}: {
  players: MediaPlayerInfo[];
  myId: string;
  lang: Lang;
  livekitEnabled: boolean;
  media: MediaSnapshot;
  onToggleCamera: () => void;
  onToggleMic: () => void;
}) {
  const t = (key: string) => TEXT[lang][key] ?? TEXT.en[key] ?? key;
  const anyVideo = players.some((p) => Boolean(media.streams.get(p.id)?.getVideoTracks().some((tr) => tr.readyState === "live" && tr.enabled)));
  const activeVoicePlayers = players.filter((p) => {
    const self = p.id === myId;
    const stream = media.streams.get(p.id);
    const hasAudio = self
      ? media.audioOn
      : Boolean(stream?.getAudioTracks().some((tr) => tr.readyState === "live" && tr.enabled));
    return hasAudio || media.speaking.has(p.id);
  });

  return (
    <section className={`media-panel${anyVideo ? " has-video-grid" : " is-compact-voice"}`}>
      <div className="media-panel__heading">
        <div>
          <p className="eyebrow">{t("mediaTitle")}</p>
          <small>
            {!livekitEnabled
              ? (lang === "th" ? "ตั้งค่า LIVEKIT_URL เพื่อเปิดเสียง/วิดีโอ" : "Configure LIVEKIT_URL for voice & video")
              : media.connecting
                ? (lang === "th" ? "กำลังเชื่อมต่อเซิร์ฟเวอร์เสียง/วิดีโอ…" : "Connecting voice & video…")
                : anyVideo || activeVoicePlayers.length > 0
                  ? t("mediaHint")
                  : (lang === "th" ? "กดเปิดไมค์หรือกล้องได้ทุกเมื่อ" : "Mic & camera ready anytime")}
          </small>
        </div>
        <div className="media-controls">
          <button type="button" className={`media-toggle${media.videoOn ? " is-on" : ""}`} onClick={onToggleCamera} disabled={!livekitEnabled || media.busyVideo}>
            {media.videoOn ? <Video size={16} /> : <VideoOff size={16} />}
            <span>{media.busyVideo ? "…" : media.videoOn ? t("cameraOn") : t("cameraOff")}</span>
          </button>
          <button type="button" className={`media-toggle${media.audioOn ? " is-on" : ""}`} onClick={onToggleMic} disabled={!livekitEnabled || media.busyAudio}>
            {media.audioOn ? <Mic size={16} /> : <MicOff size={16} />}
            <span>{media.busyAudio ? "…" : media.audioOn ? t("micOn") : t("micOff")}</span>
          </button>
        </div>
      </div>

      {anyVideo ? (
        <div className="media-tiles">
          {players.map((player) => {
            const self = player.id === myId;
            const stream = media.streams.get(player.id);
            const hasVideo = Boolean(stream?.getVideoTracks().some((tr) => tr.readyState === "live" && tr.enabled));
            const hasAudio = self
              ? media.audioOn
              : Boolean(stream?.getAudioTracks().some((tr) => tr.readyState === "live" && tr.enabled));
            const isSpeaking = media.speaking.has(player.id);
            return (
              <article key={player.id} className={`media-tile${self ? " is-self" : ""}${hasVideo ? " has-video" : ""}${isSpeaking ? " is-speaking" : ""}`}>
                <div className="media-tile__screen">
                  {stream && <StreamElement stream={stream} self={self} />}
                  {!hasVideo && (
                    <div className="media-avatar">
                      <span>{initials(player.name)}</span>
                      <small>{player.connected === false ? t("disconnected") : t("noCamera")}</small>
                    </div>
                  )}
                  <div className="media-tile__badge">
                    <i className={hasAudio || isSpeaking ? "mic-live" : "mic-muted"}>{hasAudio || isSpeaking ? <Mic size={12} /> : <MicOff size={12} />}</i>
                    <span>{self ? t("you") : player.name}</span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <>
          {activeVoicePlayers.length > 0 && (
            <div className="media-voice-strip" aria-label={t("mediaTitle")}>
              {activeVoicePlayers.map((player) => {
                const self = player.id === myId;
                const isSpeaking = media.speaking.has(player.id);
                return (
                  <span key={player.id} className={`media-voice-pill${self ? " is-self" : ""}${isSpeaking ? " is-speaking" : ""}`}>
                    <Mic size={12} />
                    <span>{self ? t("you") : player.name}</span>
                  </span>
                );
              })}
            </div>
          )}
          <div className="sr-only" aria-hidden="true">
            {players.map((player) => {
              const self = player.id === myId;
              const stream = media.streams.get(player.id);
              return !self && stream ? <StreamElement key={player.id} stream={stream} self={false} /> : null;
            })}
          </div>
        </>
      )}
    </section>
  );
}
