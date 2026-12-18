import { ConnectionState, Room, RoomEvent, Track, type RemoteParticipant } from "livekit-client";

type MediaKind = "audio" | "video";

const AUDIO_OPTIONS = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

const VIDEO_OPTIONS = {
  resolution: { width: 320, height: 240, frameRate: 15 },
  frameRate: { ideal: 15, max: 20 },
};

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

export class LiveKitMedia {
  private room: Room | null = null;
  private roomVersion = 0;
  private connectPromise: Promise<boolean> | null = null;
  private lastTicket: { url: string; token: string; selfId: string } | null = null;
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

  async connect(url: string, token: string, selfId: string): Promise<boolean> {
    if (!url || !token) return false;

    // Keep existing healthy connection for the same participant & server (avoid tearing down cam/mic on WS resume)
    if (
      this.room &&
      this.selfId === selfId &&
      this.lastTicket?.url === url &&
      (this.connectPromise || this.room.state === ConnectionState.Connected)
    ) {
      this.lastTicket = { url, token, selfId };
      if (this.connectPromise) return this.connectPromise;
      return true;
    }

    this.lastTicket = { url, token, selfId };
    await this.disconnect(false);
    this.selfId = selfId;
    this.connecting = true;
    this.emit();

    const room = new Room({
      adaptiveStream: false,
      dynacast: true,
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
      this.audioOn = room.localParticipant.isMicrophoneEnabled;
      this.videoOn = room.localParticipant.isCameraEnabled;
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
      this.speaking = new Set(speakers.map((p) => p.identity));
      this.emit();
    });
    room.on(RoomEvent.Disconnected, () => {
      if (!this.isCurrent(room, version)) return;
      this.connecting = false;
      this.audioOn = false;
      this.videoOn = false;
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
          return false;
        }
        this.connecting = false;
        for (const participant of room.remoteParticipants.values()) {
          syncParticipantTracks(participant);
        }
        syncLocalState();
        // Apply any camera/mic toggle requested while connecting
        if (this.wants.audio) void this.applyKind("audio");
        if (this.wants.video) void this.applyKind("video");
        return true;
      } catch (err) {
        if (this.isCurrent(room, version)) {
          this.connecting = false;
          const detail = err instanceof Error && err.message ? ` (${err.message})` : "";
          this.onError(`Unable to connect to LiveKit media server.${detail}`);
          await this.disconnect(false);
        }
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
      if (pub.track?.mediaStreamTrack && !pub.isMuted) {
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

  private async applyKind(kind: MediaKind): Promise<void> {
    const queued = this.operations[kind];
    const op = queued
      .catch(() => {})
      .then(async () => {
        if (kind === "audio") this.busyAudio = true;
        else this.busyVideo = true;
        this.emit();

        try {
          if (this.connectPromise) await this.connectPromise;
          else if ((!this.room || this.room.state !== ConnectionState.Connected) && this.lastTicket) {
            await this.connect(this.lastTicket.url, this.lastTicket.token, this.lastTicket.selfId);
          }

          const room = this.room;
          if (!room || room.state !== ConnectionState.Connected) return;

          const enable = this.wants[kind];
          if (kind === "audio") {
            await room.localParticipant.setMicrophoneEnabled(enable, AUDIO_OPTIONS);
            this.audioOn = room.localParticipant.isMicrophoneEnabled;
          } else {
            await room.localParticipant.setCameraEnabled(enable, VIDEO_OPTIONS).catch(async () => {
              // Fallback without resolution constraints on picky mobile/desktop cameras
              await room.localParticipant.setCameraEnabled(enable);
            });
            this.videoOn = room.localParticipant.isCameraEnabled;
          }
          this.refreshLocalStream();
          this.emit();
        } catch (err) {
          this.wants[kind] = false;
          if (kind === "audio") this.audioOn = false;
          else this.videoOn = false;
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
    this.wants.audio = !this.wants.audio;
    if (this.room && typeof this.room.startAudio === "function") {
      void this.room.startAudio().catch(() => {});
    }
    await this.applyKind("audio");
    return this.audioOn;
  }

  async toggleVideo(): Promise<boolean> {
    this.wants.video = !this.wants.video;
    if (this.room && typeof this.room.startAudio === "function") {
      void this.room.startAudio().catch(() => {});
    }
    await this.applyKind("video");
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
