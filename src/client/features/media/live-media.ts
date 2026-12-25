import { ConnectionState, Room, RoomEvent, Track, type RemoteParticipant } from "livekit-client";
import { setAudioSession } from "../../audio/audio";

type MediaKind = "audio" | "video";

const AUDIO_OPTIONS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

const VIDEO_CONSTRAINTS: MediaTrackConstraints = {
  facingMode: "user",
  width: { ideal: 320, max: 640 },
  height: { ideal: 240, max: 480 },
  frameRate: { ideal: 15, max: 20 },
};

const MOBILE_VIDEO_CONSTRAINTS: MediaTrackConstraints = {
  facingMode: "user",
  width: { ideal: 240, max: 320 },
  height: { ideal: 180, max: 240 },
  frameRate: { ideal: 12, max: 15 },
};

function isCoarsePointerDevice(): boolean {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.("(pointer: coarse)").matches);
}

export interface MediaSnapshot {
  connected: boolean;
  connecting: boolean;
  audioOn: boolean;
  videoOn: boolean;
  busyAudio: boolean;
  busyVideo: boolean;
  streams: Map<string, MediaStream>;
  speaking: Set<string>;
}

/** True when both sets hold the same participant identities. */
function sameSpeakers(current: Set<string>, next: Set<string>): boolean {
  if (current.size !== next.size) return false;
  for (const id of next) {
    if (!current.has(id)) return false;
  }
  return true;
}

export class LiveKitMedia {
  private room: Room | null = null;
  private roomVersion = 0;
  private connectPromise: Promise<boolean> | null = null;
  private lastTicket: { url: string; token: string; selfId: string } | null = null;
  private ticketWaiters: Array<(ok: boolean) => void> = [];
  private streams = new Map<string, MediaStream>();
  private speaking = new Set<string>();
  private wants: Record<MediaKind, boolean> = { audio: false, video: false };
  private operations: Record<MediaKind, Promise<void>> = {
    audio: Promise.resolve(),
    video: Promise.resolve(),
  };
  private audioOn = false;
  private videoOn = false;
  private connecting = false;
  private busyAudio = false;
  private busyVideo = false;
  private selfId = "";

  constructor(
    private onUpdate: (snapshot: MediaSnapshot) => void,
    private onError: (message: string) => void,
  ) {}

  getSnapshot(): MediaSnapshot {
    return {
      connected: this.room?.state === ConnectionState.Connected,
      connecting: this.connecting,
      audioOn: this.audioOn,
      videoOn: this.videoOn,
      busyAudio: this.busyAudio,
      busyVideo: this.busyVideo,
      streams: new Map(this.streams),
      speaking: new Set(this.speaking),
    };
  }

  private emit(): void {
    this.onUpdate(this.getSnapshot());
  }

  private isCurrent(room: Room, version: number): boolean {
    return this.room === room && this.roomVersion === version;
  }

  invalidateTicket(): void {
    if (this.room?.state !== ConnectionState.Connected && !this.connectPromise) {
      this.lastTicket = null;
    }
  }

  private resolveTicketWaiters(ok: boolean): void {
    if (!this.ticketWaiters.length) return;
    const waiters = this.ticketWaiters.splice(0);
    for (const resolve of waiters) resolve(ok);
  }

  private waitForConnect(timeoutMs = 5000): Promise<boolean> {
    if (this.room?.state === ConnectionState.Connected) return Promise.resolve(true);
    if (this.connectPromise) return this.connectPromise;
    if (this.lastTicket) {
      return this.connect(this.lastTicket.url, this.lastTicket.token, this.lastTicket.selfId);
    }
    return new Promise((resolve) => {
      const timer = window.setTimeout(() => {
        const idx = this.ticketWaiters.indexOf(onReady);
        if (idx >= 0) this.ticketWaiters.splice(idx, 1);
        resolve(false);
      }, timeoutMs);
      const onReady = (ok: boolean) => {
        window.clearTimeout(timer);
        resolve(ok);
      };
      this.ticketWaiters.push(onReady);
    });
  }

  async connect(url: string, token: string, selfId: string): Promise<boolean> {
    if (!url || !token) {
      this.resolveTicketWaiters(false);
      return false;
    }

    // Keep existing healthy connection for the same participant & server (avoid tearing down cam/mic on WS resume)
    if (
      this.room &&
      this.selfId === selfId &&
      this.lastTicket?.url === url &&
      (this.room.state === ConnectionState.Connected || (this.connectPromise && this.lastTicket?.token === token))
    ) {
      this.lastTicket = { url, token, selfId };
      const ok = this.connectPromise ? await this.connectPromise : true;
      this.resolveTicketWaiters(ok);
      return ok;
    }

    this.lastTicket = { url, token, selfId };
    await this.disconnect(false);
    this.selfId = selfId;
    this.connecting = true;
    this.emit();

    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
      stopLocalTrackOnUnpublish: true,
    });
    const version = ++this.roomVersion;
    this.room = room;

    const syncParticipantTracks = (participant: RemoteParticipant) => {
      if (!this.isCurrent(room, version)) return;
      const id = participant.identity;
      const stream = new MediaStream();
      for (const pub of participant.trackPublications.values()) {
        if (pub.track?.mediaStreamTrack && !pub.isMuted) stream.addTrack(pub.track.mediaStreamTrack);
      }
      if (stream.getTracks().length > 0) this.streams.set(id, stream);
      else this.streams.delete(id);
      this.emit();
    };

    const syncLocalState = () => {
      if (!this.isCurrent(room, version)) return;
      const micPub = room.localParticipant.getTrackPublication(Track.Source.Microphone);
      const camPub = room.localParticipant.getTrackPublication(Track.Source.Camera);
      this.audioOn = Boolean(micPub?.track && !micPub.isMuted && micPub.track.mediaStreamTrack.readyState === "live");
      this.videoOn = Boolean(camPub?.track && !camPub.isMuted && camPub.track.mediaStreamTrack.readyState === "live");
      if (!this.audioOn && !this.wants.audio) setAudioSession("playback");
      this.refreshLocalStream();
      this.emit();
    };

    room.on(RoomEvent.TrackSubscribed, (_track, _pub, participant) => syncParticipantTracks(participant));
    room.on(RoomEvent.TrackUnsubscribed, (_track, _pub, participant) => syncParticipantTracks(participant));
    room.on(RoomEvent.TrackMuted, (_pub, participant) => {
      if (participant.identity === this.selfId) syncLocalState();
      else syncParticipantTracks(participant as RemoteParticipant);
    });
    room.on(RoomEvent.TrackUnmuted, (_pub, participant) => {
      if (participant.identity === this.selfId) syncLocalState();
      else syncParticipantTracks(participant as RemoteParticipant);
    });
    room.on(RoomEvent.LocalTrackPublished, syncLocalState);
    room.on(RoomEvent.LocalTrackUnpublished, syncLocalState);
    room.on(RoomEvent.ParticipantDisconnected, (participant) => {
      if (!this.isCurrent(room, version)) return;
      this.streams.delete(participant.identity);
      this.speaking.delete(participant.identity);
      this.emit();
    });
    room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
      if (!this.isCurrent(room, version)) return;
      const next = new Set(speakers.map((p) => p.identity));
      // LiveKit reports a new list whenever the loudest speaker changes. The speaking marks only
      // need membership, so an unchanged set must not re-render the whole app.
      if (sameSpeakers(this.speaking, next)) return;
      this.speaking = next;
      this.emit();
    });
    room.on(RoomEvent.Disconnected, () => {
      if (!this.isCurrent(room, version)) return;
      this.connecting = false;
      this.audioOn = false;
      this.videoOn = false;
      this.wants.audio = false;
      this.wants.video = false;
      this.lastTicket = null;
      setAudioSession("playback");
      this.streams.clear();
      this.speaking.clear();
      this.emit();
    });

    let promise: Promise<boolean> | null = null;
    promise = (async () => {
      try {
        await room.connect(url, token);
        if (!this.isCurrent(room, version)) {
          await room.disconnect(true).catch(() => {});
          this.resolveTicketWaiters(false);
          return false;
        }
        this.connecting = false;
        for (const participant of room.remoteParticipants.values()) {
          syncParticipantTracks(participant);
        }
        syncLocalState();
        this.resolveTicketWaiters(true);
        return true;
      } catch (err) {
        if (this.isCurrent(room, version)) {
          this.connecting = false;
          this.lastTicket = null;
          const detail = err instanceof Error && err.message ? ` (${err.message})` : "";
          this.onError(`Unable to connect to LiveKit media server.${detail}`);
          await this.disconnect(false);
        }
        this.resolveTicketWaiters(false);
        return false;
      } finally {
        if (this.connectPromise === promise) this.connectPromise = null;
      }
    })();

    this.connectPromise = promise;
    return promise;
  }

  private refreshLocalStream(): void {
    if (!this.room || !this.selfId) return;
    const stream = new MediaStream();
    for (const pub of this.room.localParticipant.trackPublications.values()) {
      if (pub.track?.mediaStreamTrack && !pub.isMuted && pub.track.mediaStreamTrack.readyState === "live") {
        stream.addTrack(pub.track.mediaStreamTrack);
      }
    }
    if (stream.getTracks().length > 0) this.streams.set(this.selfId, stream);
    else this.streams.delete(this.selfId);
  }

  private formatDeviceError(err: unknown, kind: MediaKind): string {
    if (!navigator.mediaDevices?.getUserMedia) {
      return "Camera and microphone require HTTPS.";
    }
    const name = err instanceof Error ? err.name : "";
    if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
      return "Camera or microphone permission was denied.";
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      return kind === "video" ? "No camera device found." : "No microphone device found.";
    }
    if (name === "NotReadableError" || name === "TrackStartError") {
      return kind === "video" ? "Camera is already in use by another app." : "Microphone is already in use by another app.";
    }
    return err instanceof Error && err.message ? err.message : "Camera or microphone permission was denied.";
  }

  /**
   * Call getUserMedia synchronously inside the tap gesture so mobile browsers (especially iOS Safari)
   * keep user activation even if LiveKit WebRTC connection is still finishing.
   */
  private captureRawTrack(kind: MediaKind): Promise<MediaStreamTrack> {
    if (!navigator.mediaDevices?.getUserMedia) {
      return Promise.reject(new Error("Camera and microphone require HTTPS."));
    }
    if (kind === "audio") {
      return navigator.mediaDevices.getUserMedia({ audio: AUDIO_OPTIONS, video: false }).then((stream) => {
        const track = stream.getAudioTracks()[0];
        if (!track) throw new Error("No microphone device found.");
        return track;
      });
    }
    const videoConstraints = isCoarsePointerDevice() ? MOBILE_VIDEO_CONSTRAINTS : VIDEO_CONSTRAINTS;
    return navigator.mediaDevices
      .getUserMedia({ video: videoConstraints, audio: false })
      .catch((err) => {
        const name = err instanceof Error ? err.name : "";
        if (name === "OverconstrainedError" || name === "ConstraintNotSatisfiedError") {
          return navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false }).catch(() =>
            navigator.mediaDevices.getUserMedia({ video: true, audio: false }),
          );
        }
        throw err;
      })
      .then((stream) => {
        const track = stream.getVideoTracks()[0];
        if (!track) throw new Error("No camera device found.");
        return track;
      });
  }

  private async applyKind(kind: MediaKind, capturedPromise: Promise<MediaStreamTrack> | null): Promise<void> {
    const queued = this.operations[kind];
    const op = queued
      .catch(() => {})
      .then(async () => {
        if (kind === "audio") this.busyAudio = true;
        else this.busyVideo = true;
        this.emit();

        let acquiredTrack: MediaStreamTrack | null = null;
        try {
          if (capturedPromise) {
            acquiredTrack = await capturedPromise;
          }

          const connected = await this.waitForConnect();
          const room = this.room;
          if (!connected || !room || room.state !== ConnectionState.Connected) {
            acquiredTrack?.stop();
            if (this.wants[kind]) {
              this.wants[kind] = false;
              if (kind === "audio") {
                this.audioOn = false;
                setAudioSession("playback");
              } else {
                this.videoOn = false;
              }
              this.onError("Unable to connect to LiveKit media server.");
            }
            return;
          }

          const source = kind === "audio" ? Track.Source.Microphone : Track.Source.Camera;
          const enable = this.wants[kind];

          if (!enable) {
            acquiredTrack?.stop();
            const existing = room.localParticipant.getTrackPublication(source);
            if (existing?.track) {
              await room.localParticipant.unpublishTrack(existing.track, true);
            }
            if (kind === "audio") {
              this.audioOn = false;
              setAudioSession("playback");
            } else {
              this.videoOn = false;
            }
            this.refreshLocalStream();
            this.emit();
            return;
          }

          const existing = room.localParticipant.getTrackPublication(source);
          if (existing?.track && existing.track.mediaStreamTrack.readyState === "live") {
            acquiredTrack?.stop();
            if (existing.isMuted) await existing.unmute();
          } else {
            if (existing?.track) {
              await room.localParticipant.unpublishTrack(existing.track, true).catch(() => {});
            }
            const rawTrack = acquiredTrack ?? (await this.captureRawTrack(kind));
            acquiredTrack = rawTrack;
            if (!this.wants[kind]) {
              rawTrack.stop();
              return;
            }
            const coarse = isCoarsePointerDevice();
            const pub = await room.localParticipant.publishTrack(
              rawTrack,
              kind === "video"
                ? {
                    source,
                    simulcast: false,
                    videoEncoding: {
                      maxBitrate: coarse ? 150_000 : 280_000,
                      maxFramerate: coarse ? 12 : 18,
                    },
                  }
                : { source },
            );
            acquiredTrack = null; // Owned by LiveKit LocalTrackPublication now
            const publishedTrack = pub.track?.mediaStreamTrack ?? rawTrack;
            publishedTrack.addEventListener(
              "ended",
              () => {
                if (this.room !== room) return;
                this.wants[kind] = false;
                if (kind === "audio") {
                  this.audioOn = false;
                  setAudioSession("playback");
                } else {
                  this.videoOn = false;
                }
                void room.localParticipant.unpublishTrack(publishedTrack, true).catch(() => {});
                this.refreshLocalStream();
                this.emit();
              },
              { once: true },
            );
          }

          const activePub = room.localParticipant.getTrackPublication(source);
          const isLive = Boolean(activePub?.track && !activePub.isMuted && activePub.track.mediaStreamTrack.readyState === "live");
          if (kind === "audio") this.audioOn = isLive;
          else this.videoOn = isLive;
          this.refreshLocalStream();
          this.emit();
        } catch (err) {
          acquiredTrack?.stop();
          this.wants[kind] = false;
          if (kind === "audio") {
            this.audioOn = false;
            setAudioSession("playback");
          } else {
            this.videoOn = false;
          }
          this.refreshLocalStream();
          this.onError(this.formatDeviceError(err, kind));
          this.emit();
        } finally {
          if (kind === "audio") this.busyAudio = false;
          else this.busyVideo = false;
          this.emit();
        }
      });

    this.operations[kind] = op;
    await op;
  }

  async toggleAudio(): Promise<boolean> {
    if (this.busyAudio) return this.audioOn;
    const enable = !this.audioOn;
    this.wants.audio = enable;
    setAudioSession(enable ? "play-and-record" : "playback");
    if (this.room && typeof this.room.startAudio === "function") {
      void this.room.startAudio().catch(() => {});
    }
    const existing = this.room?.localParticipant.getTrackPublication(Track.Source.Microphone);
    const needCapture = enable && !(existing?.track && existing.track.mediaStreamTrack.readyState === "live");
    const capturedPromise = needCapture ? this.captureRawTrack("audio") : null;
    capturedPromise?.catch(() => {});
    await this.applyKind("audio", capturedPromise);
    return this.audioOn;
  }

  async toggleVideo(): Promise<boolean> {
    if (this.busyVideo) return this.videoOn;
    const enable = !this.videoOn;
    this.wants.video = enable;
    if (this.room && typeof this.room.startAudio === "function") {
      void this.room.startAudio().catch(() => {});
    }
    const existing = this.room?.localParticipant.getTrackPublication(Track.Source.Camera);
    const needCapture = enable && !(existing?.track && existing.track.mediaStreamTrack.readyState === "live");
    const capturedPromise = needCapture ? this.captureRawTrack("video") : null;
    capturedPromise?.catch(() => {});
    await this.applyKind("video", capturedPromise);
    return this.videoOn;
  }

  async disconnect(resetWants = true): Promise<void> {
    const room = this.room;
    this.room = null;
    this.roomVersion += 1;
    this.connectPromise = null;
    this.connecting = false;
    this.busyAudio = false;
    this.busyVideo = false;
    this.audioOn = false;
    this.videoOn = false;
    if (resetWants) {
      this.wants.audio = false;
      this.wants.video = false;
      setAudioSession("playback");
      this.resolveTicketWaiters(false);
    }
    this.streams.clear();
    this.speaking.clear();
    if (room) {
      for (const pub of room.localParticipant.trackPublications.values()) {
        if (pub.source === Track.Source.Camera || pub.source === Track.Source.Microphone) {
          pub.track?.stop();
        }
      }
      await room.disconnect(true).catch(() => {});
    }
    this.emit();
  }
}
