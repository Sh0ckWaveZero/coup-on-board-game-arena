import { useEffect, useRef } from "react";

export function hasLiveTrack(stream: MediaStream | undefined, kind: "audio" | "video") {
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

/** Plays a participant's video in its element, and their audio unless it is the viewer's own. */
export function useStreamPlayback(stream: MediaStream, self: boolean) {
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

  return { videoRef, hasVideo };
}
