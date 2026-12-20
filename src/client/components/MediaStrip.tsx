import { useEffect, useRef } from "react";
import { Mic, MicOff, Video, VideoOff } from "lucide-react";
import { TEXT, type Lang } from "../../shared/engine";
import type { MediaSnapshot } from "../live-media";

export interface MediaPlayerInfo {
  id: string;
  name: string;
  connected?: boolean;
}

function hasLiveTrack(stream: MediaStream | undefined, kind: "audio" | "video") {
  return Boolean(stream?.getTracks().some((track) => track.kind === kind && track.readyState === "live" && track.enabled));
}

let sharedAudioContext: AudioContext | undefined;

function getSharedAudioContext() {
  sharedAudioContext ??= new AudioContext();
  return sharedAudioContext;
}

function useRemoteAudio(stream: MediaStream, self: boolean) {
  const trackIds = stream.getAudioTracks()
    .filter((track) => track.readyState === "live" && track.enabled)
    .map((track) => track.id)
    .join(":");

  useEffect(() => {
    if (self || !trackIds) return;
    const audioTracks = stream.getAudioTracks().filter((track) => track.readyState === "live" && track.enabled);
    if (!audioTracks.length) return;
    const context = getSharedAudioContext();
    const audioStream = new MediaStream(audioTracks);
    const source = context.createMediaStreamSource(audioStream);
    source.connect(context.destination);
    const resumeAfterInteraction = () => {
      void context.resume().catch(() => {});
    };
    document.addEventListener("pointerdown", resumeAfterInteraction);
    document.addEventListener("keydown", resumeAfterInteraction);
    void context.resume().catch(() => {});
    return () => {
      source.disconnect();
      document.removeEventListener("pointerdown", resumeAfterInteraction);
      document.removeEventListener("keydown", resumeAfterInteraction);
    };
  }, [stream, self, trackIds]);
}

function StreamElement({ stream, self }: { stream: MediaStream; self: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hasVideo = hasLiveTrack(stream, "video");
  useRemoteAudio(stream, self);

  useEffect(() => {
    const element = videoRef.current;
    if (!element) return;
    element.srcObject = stream;
    void element.play().catch(() => {});
    return () => {
      if (element.srcObject === stream) element.srcObject = null;
    };
  }, [stream, hasVideo]);

  return (
    <video
      ref={videoRef}
      className={hasVideo ? undefined : "sr-only"}
      autoPlay
      playsInline
      muted
      disablePictureInPicture
      aria-label={hasVideo ? "Participant video" : undefined}
    />
  );
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).map((part) => part[0]).slice(0, 2).join("").toUpperCase() || "?";
}

function MediaHeading({
  lang,
  livekitEnabled,
  media,
  hasActivity,
  onToggleCamera,
  onToggleMic,
}: {
  lang: Lang;
  livekitEnabled: boolean;
  media: MediaSnapshot;
  hasActivity: boolean;
  onToggleCamera: () => void;
  onToggleMic: () => void;
}) {
  const t = (key: string) => TEXT[lang][key] ?? TEXT.en[key] ?? key;
  const hint = getMediaHint(lang, livekitEnabled, media.connecting, hasActivity, t("mediaHint"));

  return (
    <div className="media-panel__heading">
      <div>
        <p className="eyebrow">{t("mediaTitle")}</p>
        <small>{hint}</small>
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
  );
}

function getMediaHint(lang: Lang, livekitEnabled: boolean, connecting: boolean, hasActivity: boolean, readyHint: string) {
  if (!livekitEnabled) return lang === "th" ? "ตั้งค่า LIVEKIT_URL เพื่อเปิดเสียง/วิดีโอ" : "Configure LIVEKIT_URL for voice & video";
  if (connecting) return lang === "th" ? "กำลังเชื่อมต่อเซิร์ฟเวอร์เสียง/วิดีโอ…" : "Connecting voice & video…";
  if (hasActivity) return readyHint;
  return lang === "th" ? "กดเปิดไมค์หรือกล้องได้ทุกเมื่อ" : "Mic & camera ready anytime";
}

function MediaTile({
  player,
  self,
  stream,
  media,
  lang,
}: {
  player: MediaPlayerInfo;
  self: boolean;
  stream: MediaStream | undefined;
  media: MediaSnapshot;
  lang: Lang;
}) {
  const t = (key: string) => TEXT[lang][key] ?? TEXT.en[key] ?? key;
  const hasVideo = hasLiveTrack(stream, "video");
  const hasAudio = self ? media.audioOn : hasLiveTrack(stream, "audio");
  const isSpeaking = media.speaking.has(player.id);
  const isAudible = hasAudio || isSpeaking;

  return (
    <article className={`media-tile${self ? " is-self" : ""}${hasVideo ? " has-video" : ""}${isSpeaking ? " is-speaking" : ""}`}>
      <div className="media-tile__screen">
        {stream && <StreamElement stream={stream} self={self} />}
        {!hasVideo && (
          <div className="media-avatar">
            <span>{initials(player.name)}</span>
            <small>{player.connected === false ? t("disconnected") : t("noCamera")}</small>
          </div>
        )}
        <div className="media-tile__badge">
          <i className={isAudible ? "mic-live" : "mic-muted"}>{isAudible ? <Mic size={12} /> : <MicOff size={12} />}</i>
          <span>{self ? t("you") : player.name}</span>
        </div>
      </div>
    </article>
  );
}

function MediaTiles({ players, myId, media, lang }: {
  players: MediaPlayerInfo[];
  myId: string;
  media: MediaSnapshot;
  lang: Lang;
}) {
  return (
    <div className="media-tiles">
      {players.map((player) => (
        <MediaTile
          key={player.id}
          player={player}
          self={player.id === myId}
          stream={media.streams.get(player.id)}
          media={media}
          lang={lang}
        />
      ))}
    </div>
  );
}

function VoiceStrip({ players, myId, media, lang }: {
  players: MediaPlayerInfo[];
  myId: string;
  media: MediaSnapshot;
  lang: Lang;
}) {
  const voicePlayers = players.filter((player) => {
    const self = player.id === myId;
    const stream = media.streams.get(player.id);
    return (self ? media.audioOn : hasLiveTrack(stream, "audio")) || media.speaking.has(player.id);
  });
  const t = (key: string) => TEXT[lang][key] ?? TEXT.en[key] ?? key;

  return (
    <div className="media-voice-strip" aria-label={t("mediaTitle")}>
      {voicePlayers.map((player) => {
        const self = player.id === myId;
        const isSpeaking = media.speaking.has(player.id);
        return (
          <span key={player.id} className={`media-voice-pill${self ? " is-self" : ""}${isSpeaking ? " is-speaking" : ""}`}>
            <Mic size={12} />
            <span>{self ? t("you") : player.name}</span>
          </span>
        );
      })}
      <div className="sr-only" aria-hidden="true">
        {players.map((player) => {
          const stream = media.streams.get(player.id);
          return player.id !== myId && stream ? <StreamElement key={player.id} stream={stream} self={false} /> : null;
        })}
      </div>
    </div>
  );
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
  const anyVideo = players.some((player) => hasLiveTrack(media.streams.get(player.id), "video"));
  const activeVoicePlayers = players.filter((player) => {
    const self = player.id === myId;
    const stream = media.streams.get(player.id);
    return (self ? media.audioOn : hasLiveTrack(stream, "audio")) || media.speaking.has(player.id);
  });

  return (
    <section className={`media-panel${anyVideo ? " has-video-grid" : " is-compact-voice"}`}>
      <MediaHeading
        lang={lang}
        livekitEnabled={livekitEnabled}
        media={media}
        hasActivity={anyVideo || activeVoicePlayers.length > 0}
        onToggleCamera={onToggleCamera}
        onToggleMic={onToggleMic}
      />
      {anyVideo ? (
        <MediaTiles players={players} myId={myId} media={media} lang={lang} />
      ) : activeVoicePlayers.length > 0 ? (
        <VoiceStrip players={players} myId={myId} media={media} lang={lang} />
      ) : null}
    </section>
  );
}
