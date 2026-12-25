import { useCallback, useEffect, useRef, useState } from "react";
import { localizeError } from "../../../shared/engine";
import type { LiveKitMedia, MediaSnapshot } from "../../features/media/live-media";
import type { LiveValues } from "./useLiveValues";
import type { SendRoom } from "./useRoomConnection";
import type { ShowToast } from "./useToast";

export type EnsureLiveMedia = () => Promise<LiveKitMedia>;

/** Voice and video. The client is loaded only in online rooms that have LiveKit enabled. */
export function useLiveMedia({ live, roomId, livekitEnabled, showToast }: {
  live: LiveValues;
  roomId: string | null;
  livekitEnabled: boolean;
  showToast: ShowToast;
}) {
  const [media, setMedia] = useState<MediaSnapshot>({
    connected: false,
    connecting: false,
    audioOn: false,
    videoOn: false,
    busyAudio: false,
    busyVideo: false,
    streams: new Map(),
    speaking: new Set(),
  });
  const liveMediaRef = useRef<LiveKitMedia | null>(null);
  const liveMediaPromiseRef = useRef<Promise<LiveKitMedia> | null>(null);

  const ensureLiveMedia = useCallback(async (): Promise<LiveKitMedia> => {
    if (liveMediaRef.current) return liveMediaRef.current;
    if (!liveMediaPromiseRef.current) {
      liveMediaPromiseRef.current = import("../../features/media/live-media")
        .then(({ LiveKitMedia }) => {
          const client = new LiveKitMedia(
            (snapshot) => setMedia(snapshot),
            (err) => showToast(localizeError(err, live.current.lang)),
          );
          liveMediaRef.current = client;
          return client;
        })
        .catch((err) => {
          liveMediaPromiseRef.current = null;
          throw err;
        });
    }
    return liveMediaPromiseRef.current;
  }, [showToast, live]);

  useEffect(() => {
    if (roomId && livekitEnabled) {
      void ensureLiveMedia();
    }
  }, [roomId, livekitEnabled, ensureLiveMedia]);

  useEffect(() => {
    return () => {
      void liveMediaRef.current?.disconnect();
      liveMediaRef.current = null;
      liveMediaPromiseRef.current = null;
    };
  }, []);

  const disconnectMedia = useCallback(() => {
    void liveMediaRef.current?.disconnect();
  }, []);

  return { media, ensureLiveMedia, disconnectMedia };
}

export function useMediaToggles(ensureLiveMedia: EnsureLiveMedia, sendRoom: SendRoom) {
  const handleToggleCamera = useCallback(async () => {
    const client = await ensureLiveMedia();
    if (!client.getSnapshot().connected && !client.getSnapshot().connecting) {
      client.invalidateTicket();
      sendRoom("request-livekit-ticket");
    }
    const videoOn = await client.toggleVideo();
    sendRoom("media-status", { audioOn: client.getSnapshot().audioOn, videoOn });
  }, [sendRoom, ensureLiveMedia]);

  const handleToggleMic = useCallback(async () => {
    const client = await ensureLiveMedia();
    if (!client.getSnapshot().connected && !client.getSnapshot().connecting) {
      client.invalidateTicket();
      sendRoom("request-livekit-ticket");
    }
    const audioOn = await client.toggleAudio();
    sendRoom("media-status", { audioOn, videoOn: client.getSnapshot().videoOn });
  }, [sendRoom, ensureLiveMedia]);

  return { handleToggleCamera, handleToggleMic };
}
