import { AccessToken, RoomServiceClient, TrackSource } from "livekit-server-sdk";

const rawUrl = (process.env.LIVEKIT_URL ?? "").trim();
const rawInternalUrl = (process.env.LIVEKIT_INTERNAL_URL ?? rawUrl).trim();
const LIVEKIT_API_KEY = (process.env.LIVEKIT_API_KEY ?? "").trim();
const LIVEKIT_API_SECRET = (process.env.LIVEKIT_API_SECRET ?? "").trim();

const LIVEKIT_URL = rawUrl.replace(/^http:\/\//i, "ws://").replace(/^https:\/\//i, "wss://");
const LIVEKIT_API_URL = rawInternalUrl.replace(/^ws:\/\//i, "http://").replace(/^wss:\/\//i, "https://");

const configured = Boolean(
  LIVEKIT_URL &&
  LIVEKIT_API_KEY &&
  LIVEKIT_API_SECRET &&
  /^wss?:\/\//i.test(LIVEKIT_URL),
);

const service = configured
  ? new RoomServiceClient(LIVEKIT_API_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
      requestTimeout: 6,
    })
  : null;

export function isLiveKitEnabled(): boolean {
  return configured;
}

export class RoomConference {
  readonly roomName: string;
  private setup?: Promise<unknown>;
  private closed = false;

  constructor(roomCode: string, existingRoomName?: string) {
    this.roomName = existingRoomName || `coup-${roomCode.toLowerCase()}-${crypto.randomUUID().slice(0, 8)}`;
  }

  async createTicket(identity: string, name: string): Promise<{ url: string; token: string } | null> {
    if (!configured || !service || this.closed) return null;
    this.setup ??= service
      .createRoom({
        name: this.roomName,
        maxParticipants: 10,
        emptyTimeout: 300,
        departureTimeout: 120,
      })
      .catch((error) => {
        this.setup = undefined;
        console.warn("LiveKit createRoom pre-setup failed; falling back to JWT room auto-create:", error instanceof Error ? error.message : error);
      });
    // Do not block ticket issuance on outbound HTTP createRoom; LiveKit creates the room on join with the JWT.
    void this.setup;
    if (this.closed) return null;
    const jwt = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
      identity,
      name,
      ttl: "2h",
    });
    jwt.addGrant({
      roomJoin: true,
      room: this.roomName,
      canPublish: true,
      canSubscribe: true,
      canPublishData: false,
      canPublishSources: [TrackSource.CAMERA, TrackSource.MICROPHONE],
    });
    return { url: LIVEKIT_URL, token: await jwt.toJwt() };
  }

  drop(identity: string): void {
    if (!service || !this.setup || this.closed) return;
    void service.removeParticipant(this.roomName, identity).catch(() => {});
  }

  close(): void {
    this.closed = true;
    if (service && this.setup) {
      void this.setup.then(() => service.deleteRoom(this.roomName)).catch(() => {});
    }
  }
}
