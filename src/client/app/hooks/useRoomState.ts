import { useMemo, useState } from "react";
import { LOCAL_ID, type ChatEntry, type LobbyData, type MatchRecord, type RosterPlayer } from "../model";

export type RoomActions = ReturnType<typeof useRoomState>["roomActions"];

/** Everything the server says about the room, and who this client is in it. */
export function useRoomState() {
  const [roomId, setRoomId] = useState<string | null>(null);
  const [myId, setMyId] = useState<string>(LOCAL_ID);
  const [isHost, setIsHost] = useState(false);
  const [isSpectator, setIsSpectator] = useState(false);
  const [spectatorCount, setSpectatorCount] = useState(0);
  const [roomHostId, setRoomHostId] = useState("");
  const [livekitEnabled, setLivekitEnabled] = useState(false);
  const [lobby, setLobby] = useState<LobbyData | null>(null);
  const [rosterPlayers, setRosterPlayers] = useState<RosterPlayer[]>([]);
  const [lobbyFirstId, setLobbyFirstId] = useState<string>("random");
  /** Set while this client waits for the room to let it in; "code" joiners hold an unattached socket. forGame: the round is still being played. */
  const [joinPending, setJoinPending] = useState<{ by: "code" | "spectator"; forGame: boolean } | null>(null);
  const [joinRequests, setJoinRequests] = useState<{ requestId: string; name: string }[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatEntry[]>([]);
  const [matchHistory, setMatchHistory] = useState<MatchRecord[]>([]);
  const [turnDeadline, setTurnDeadline] = useState<number | null>(null);
  const [afkIds, setAfkIds] = useState<string[]>([]);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [roundNumber, setRoundNumber] = useState(1);
  const [seatReactions, setSeatReactions] = useState<Record<string, { id: number; emoji: string }>>({});

  const [chatOpen, setChatOpen] = useState(false);
  const [unreadChat, setUnreadChat] = useState(0);

  const roomActions = useMemo(() => ({
    setRoomId, setMyId, setIsHost, setIsSpectator, setSpectatorCount, setRoomHostId, setLivekitEnabled,
    setLobby, setRosterPlayers, setLobbyFirstId, setJoinPending, setJoinRequests, setChatMessages,
    setMatchHistory, setTurnDeadline, setAfkIds, setScores, setRoundNumber, setSeatReactions,
    setChatOpen, setUnreadChat,
    /** Drops the room itself and closes its chat. What was on the table is cleared separately. */
    clearRoom: () => {
      setJoinPending(null);
      setJoinRequests([]);
      setRoomId(null);
      setRoomHostId("");
      setLobby(null);
      setRosterPlayers([]);
      setChatOpen(false);
      setUnreadChat(0);
    },
    /** Shows an emoji over a seat for a moment. */
    showReaction: (playerId: string, emoji: string) => {
      const id = Date.now() + Math.random();
      setSeatReactions((prev) => ({ ...prev, [playerId]: { id, emoji } }));
      window.setTimeout(() => {
        setSeatReactions((prev) => (
          prev[playerId]?.id === id ? Object.fromEntries(Object.entries(prev).filter(([key]) => key !== playerId)) : prev
        ));
      }, 2200);
    },
  }), []);

  return {
    room: {
      roomId, myId, isHost, isSpectator, spectatorCount, roomHostId, livekitEnabled, lobby, rosterPlayers, lobbyFirstId,
      joinPending, joinRequests, chatMessages, matchHistory, turnDeadline, afkIds, scores, roundNumber, seatReactions,
      chatOpen, unreadChat,
    },
    roomActions,
  };
}
