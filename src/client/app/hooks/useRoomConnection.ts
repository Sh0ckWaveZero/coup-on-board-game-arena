import type { Flair } from "../../../shared/rewards";
import { useCallback, useEffect, useRef } from "react";
import { m } from "../../../paraglide/messages";
import { TEXT, localizeError, type BotDifficulty, type GameView } from "../../../shared/engine";
import { playCue } from "../../audio/audio";
import { computeReconnectDelayMs } from "../../lib/reconnect";
import { findSeat, forgetSeat, pruneSeats, saveSeat } from "../../lib/roomSeats";
import { appBasePath, type ChatEntry, type LobbyData, type MatchRecord, type SetupTab } from "../model";
import type { EnsureLiveMedia } from "./useLiveMedia";
import type { LiveValues } from "./useLiveValues";
import type { RoomActions } from "./useRoomState";
import type { TableActions } from "./useTableState";
import type { ShowToast } from "./useToast";

interface ConnectArgs {
  name?: string;
  roomCode?: string;
  roomId?: string;
  sessionToken?: string;
  soft?: boolean;
  isPublic?: boolean;
  botDifficulty?: BotDifficulty;
}

export type ConnectRoom = (mode: "create" | "join" | "spectate" | "resume", args: ConnectArgs) => void;
export type SendRoom = (type: string, payload?: Record<string, unknown>) => boolean;

/** The room's WebSocket: joining, resuming after a drop, and applying what the server sends. */
export function useRoomConnection({
  room, roomActions, tableActions, live, setSetupTab, ensureLiveMedia, resetMatchTracking, showToast, setToast, t,
}: {
  room: { roomId: string | null; joinPending: { by: "code" | "spectator" } | null };
  roomActions: RoomActions;
  tableActions: TableActions;
  live: LiveValues;
  setSetupTab: (tab: SetupTab) => void;
  ensureLiveMedia: EnsureLiveMedia;
  resetMatchTracking: () => void;
  showToast: ShowToast;
  setToast: (toast: null) => void;
  t: (key: string) => string;
}) {
  const { roomId, joinPending } = room;
  const socketRef = useRef<WebSocket | null>(null);
  const pingTimerRef = useRef<number>(0);
  const disposeSocketRef = useRef<(() => void) | null>(null);
  const suppressReconnectRef = useRef(false);
  const reconnectTimerRef = useRef<number>(0);
  const reconnectAttemptRef = useRef(0);

  const clearRoomSession = useCallback((code?: string | null) => {
    const id = code || roomId || sessionStorage.getItem("court-room-id");
    sessionStorage.removeItem("court-player-id");
    sessionStorage.removeItem("court-session-token");
    sessionStorage.removeItem("court-room-id");
    if (id) forgetSeat(id);
  }, [roomId]);

  const sendRoom = useCallback<SendRoom>((type, payload = {}) => {
    const sock = socketRef.current;
    if (!sock || sock.readyState !== WebSocket.OPEN) {
      showToast(t("reconnecting"));
      return false;
    }
    try {
      sock.send(JSON.stringify({ type, ...payload }));
      return true;
    } catch {
      showToast(t("reconnecting"));
      return false;
    }
  }, [showToast, t]);

  const connectRoom = useCallback<ConnectRoom>((mode, args) => {
    sessionStorage.removeItem("court-solo-state");
    suppressReconnectRef.current = false;
    window.clearTimeout(reconnectTimerRef.current);
    if (mode !== "resume") reconnectAttemptRef.current = 0;
    if (mode === "resume") {
      tableActions.setScreen((prev) => (prev === "game" ? prev : "lobby"));
    } else {
      roomActions.setLobby(null);
      roomActions.setRosterPlayers([]);
      tableActions.setGame(null);
      live.current.game = null;
      if (mode !== "spectate") roomActions.setIsSpectator(false);
    }
    showToast(TEXT[live.current.lang].connect, false);
    roomActions.setJoinPending(null);
    roomActions.setJoinRequests([]);
    // Local to this connection: a code joiner that drops while waiting has no seat to resume.
    let waitingByCode = false;
    let sentResume = false;

    const prevSock = socketRef.current;
    const protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const socket = new WebSocket(`${protocol}//${location.host}${appBasePath()}ws`);
    socketRef.current = socket;
    // Explicit dispose path for this connection: stop the ping timer and close the socket.
    // Invoked by the unmount cleanup effect below; socketRef.current is nulled first so the
    // socket's own close handler never schedules a reconnect for a disposed connection.
    disposeSocketRef.current = () => {
      window.clearInterval(pingTimerRef.current);
      pingTimerRef.current = 0;
      socketRef.current = null;
      try { socket.close(1000, "Component unmounted"); } catch {}
    };
    if (prevSock && prevSock !== socket && (prevSock.readyState === WebSocket.OPEN || prevSock.readyState === WebSocket.CONNECTING)) {
      try { prevSock.close(1000, "Superseded"); } catch {}
    }

    let pingTimer = 0;
    let awaitingPong = false;

    socket.addEventListener("open", () => {
      if (socketRef.current !== socket) return;
      pingTimer = window.setInterval(() => {
        if (socket.readyState !== WebSocket.OPEN) return;
        if (awaitingPong) {
          // Half-open connection: no pong/message arrived since the last ping; force reconnect to resync state.
          try { socket.close(4000, "Ping timeout"); } catch {}
          return;
        }
        awaitingPong = true;
        socket.send(JSON.stringify({ type: "ping" }));
      }, 15_000);
      pingTimerRef.current = pingTimer;
      const existingToken = args.sessionToken || sessionStorage.getItem("court-session-token");
      const existingRoom = args.roomId || sessionStorage.getItem("court-room-id");
      // A resume without a token still goes out so the server answers "expired" and the session is cleared.
      if (mode === "resume" || (mode !== "spectate" && existingToken && existingRoom && args.roomCode === existingRoom)) {
        sentResume = true;
        socket.send(JSON.stringify({ type: "resume", sessionToken: existingToken ?? "", roomId: existingRoom ?? "", soft: Boolean(args.soft) }));
      } else if (mode === "create") {
        socket.send(JSON.stringify({ type: "create", name: args.name, isPublic: Boolean(args.isPublic), botDifficulty: args.botDifficulty ?? "normal" }));
      } else if (mode === "join") {
        socket.send(JSON.stringify({ type: "join", name: args.name, roomId: args.roomCode }));
      } else if (mode === "spectate") {
        socket.send(JSON.stringify({ type: "spectate", name: args.name, roomId: args.roomCode }));
      }
    });

    socket.addEventListener("message", (event) => {
      if (socketRef.current !== socket) return;
      awaitingPong = false;
      let data: Record<string, unknown>;
      try { data = JSON.parse(String(event.data)); } catch { return; }
      const sessionPlayerId = sessionStorage.getItem("court-player-id");

      if (data.type === "join-pending") {
        waitingByCode = mode !== "spectate";
        roomActions.setJoinPending({ by: mode === "spectate" ? "spectator" : "code", forGame: Boolean(data.waitingForGame) });
        setToast(null);
      } else if (data.type === "join-denied") {
        roomActions.setJoinPending(null);
        // A code joiner holds no seat on this socket, whether or not it got as far as waiting.
        if (mode === "join") {
          waitingByCode = false;
          socketRef.current = null;
          socket.close();
        }
        showToast(localizeError(String(data.message || ""), live.current.lang) || TEXT[live.current.lang].error);
      } else if (data.type === "join-request") {
        const requestId = String(data.requestId || "");
        roomActions.setJoinRequests((prev) => [...prev.filter((item) => item.requestId !== requestId), { requestId, name: String(data.name || "") }]);
        playCue("turnPrompt", live.current.muted);
      } else if (data.type === "join-request-resolved") {
        roomActions.setJoinRequests((prev) => prev.filter((item) => item.requestId !== data.requestId));
      } else if (data.type === "joined") {
        waitingByCode = false;
        roomActions.setJoinPending(null);
        roomActions.setJoinRequests([]);
        reconnectAttemptRef.current = 0;
        const rId = String(data.roomId);
        const pId = String(data.playerId);
        const spec = Boolean(data.isSpectator);
        live.current.isSpectator = spec;
        roomActions.setIsSpectator(spec);
        roomActions.setRoomId(rId);
        roomActions.setMyId(pId);
        roomActions.setIsHost(Boolean(data.isHost));
        roomActions.setLivekitEnabled(Boolean(data.livekitEnabled));
        if (!spec) {
          const token = typeof data.sessionToken === "string" ? data.sessionToken : "";
          sessionStorage.setItem("court-player-id", pId);
          sessionStorage.setItem("court-room-id", rId);
          // The resume token only reclaims a seat in one short-lived room (no account). An XSS could read it from the
          // `joined` socket message anyway, and an HttpOnly cookie would merge per-tab seats, so web storage is kept.
          // react-doctor-disable-next-line react-doctor/auth-token-in-web-storage
          if (token) sessionStorage.setItem("court-session-token", token);
          saveSeat(rId, pId, token);
        } else {
          tableActions.setDealActive(false);
        }
        history.replaceState(null, "", `${appBasePath()}?room=${encodeURIComponent(rId)}`);
        setToast(null);
      } else if (data.type === "livekit-ticket") {
        const pId = sessionPlayerId || live.current.myId || "";
        void ensureLiveMedia().then((client) => client.connect(String(data.url), String(data.token), pId));
      } else if (data.type === "resume-declined") {
        suppressReconnectRef.current = true;
        socket.close();
        socketRef.current = null;
        roomActions.clearRoom();
        setToast(null);
        setSetupTab("join");
        tableActions.setScreen("setup");
      } else if (data.type === "lobby") {
        reconnectAttemptRef.current = 0;
        const lobbyMsg = data as unknown as LobbyData;
        roomActions.setRoomId(lobbyMsg.roomId);
        roomActions.setLobby(lobbyMsg);
        roomActions.setRosterPlayers(lobbyMsg.players.map(({ id, name, flair }) => ({ id, name, flair })));
        roomActions.setRoomHostId(lobbyMsg.hostId);
        roomActions.setIsHost(!live.current.isSpectator && lobbyMsg.hostId === (sessionPlayerId || live.current.myId));
        roomActions.setLivekitEnabled(Boolean(lobbyMsg.livekitEnabled));
        roomActions.setSpectatorCount(Array.isArray(lobbyMsg.spectators) ? lobbyMsg.spectators.length : 0);
        if (lobbyMsg.scores) roomActions.setScores(lobbyMsg.scores);
        if (typeof lobbyMsg.roundNumber === "number") roomActions.setRoundNumber(lobbyMsg.roundNumber);
        if (Array.isArray(lobbyMsg.chat)) roomActions.setChatMessages(lobbyMsg.chat);
        if (Array.isArray(lobbyMsg.history)) roomActions.setMatchHistory(lobbyMsg.history);
        roomActions.setLobbyFirstId((prev) => (prev === "random" || (prev && lobbyMsg.players.some((p) => p.id === prev)) ? prev : "random"));
        // The host can bring a finished game's room back here.
        tableActions.setGame(null);
        live.current.game = null;
        tableActions.setScreen("lobby");
      } else if (data.type === "roster") {
        if (typeof data.hostId === "string") {
          roomActions.setRoomHostId(data.hostId);
          roomActions.setIsHost(!live.current.isSpectator && data.hostId === (sessionPlayerId || live.current.myId));
        }
        if (typeof data.livekitEnabled === "boolean") roomActions.setLivekitEnabled(data.livekitEnabled);
        if (Array.isArray(data.spectators)) roomActions.setSpectatorCount(data.spectators.length);
        if (Array.isArray(data.players)) {
          roomActions.setRosterPlayers(
            (data.players as { id?: unknown; name?: unknown; flair?: Flair }[])
              .filter((p) => typeof p.id === "string" && typeof p.name === "string")
              .map((p) => ({ id: String(p.id), name: String(p.name), flair: p.flair })),
          );
        }
      } else if (data.type === "kicked") {
        suppressReconnectRef.current = true;
        socket.close();
        socketRef.current = null;
        clearRoomSession();
        roomActions.clearRoom();
        roomActions.setIsSpectator(false);
        tableActions.setGame(null);
        live.current.game = null;
        tableActions.setScreen("setup");
        showToast(m["app.kicked_by_host"]());
      } else if (data.type === "reaction") {
        const pId = String(data.playerId || "");
        const emoji = String(data.emoji || "");
        if (pId && emoji) {
          if (data.isSpectator) {
            showToast(`${String(data.playerName || "Spectator")}: ${emoji}`, false);
          } else {
            roomActions.showReaction(pId, emoji);
          }
        }
      } else if (data.type === "chat") {
        const entry = data.entry as ChatEntry | undefined;
        if (entry && typeof entry.text === "string") {
          roomActions.setChatMessages((prev) => [...prev.filter((item) => item.id !== entry.id), entry].slice(-40));
        }
      } else if (data.type === "state") {
        reconnectAttemptRef.current = 0;
        const nextState = data.state as GameView;
        const prevState = live.current.game;
        live.current.game = nextState;
        const nextDeadline =
          typeof data.turnRemainingMs === "number"
            ? Date.now() + Math.max(0, data.turnRemainingMs)
            : typeof data.turnDeadline === "number"
              ? data.turnDeadline
              : null;
        roomActions.setTurnDeadline(nextDeadline);
        roomActions.setAfkIds(Array.isArray(data.afkIds) ? data.afkIds.map(String) : []);
        if (typeof data.spectatorCount === "number") roomActions.setSpectatorCount(data.spectatorCount);
        if (data.scores && typeof data.scores === "object") roomActions.setScores(data.scores as Record<string, number>);
        if (typeof data.roundNumber === "number") roomActions.setRoundNumber(data.roundNumber);
        if (Array.isArray(data.history)) roomActions.setMatchHistory(data.history as MatchRecord[]);
        if (Array.isArray(data.chat)) roomActions.setChatMessages(data.chat as ChatEntry[]);
        if (typeof data.hostId === "string") {
          roomActions.setRoomHostId(data.hostId);
          roomActions.setIsHost(!live.current.isSpectator && data.hostId === (sessionPlayerId || live.current.myId));
        }
        if (!live.current.isSpectator && (!prevState || prevState.phase === "finished") && nextState.turnNumber === 1 && nextState.phase !== "finished") {
          resetMatchTracking();
          tableActions.clearReplacements();
          tableActions.clearSelection();
          tableActions.setDealActive(true);
        }
        tableActions.setGame(nextState);
        tableActions.setScreen("game");
      } else if (data.type === "error") {
        const msg = String(data.message || "");
        if (msg.includes("expired") && sentResume) {
          suppressReconnectRef.current = true;
          socket.close();
          socketRef.current = null;
          clearRoomSession();
          roomActions.clearRoom();
          tableActions.setGame(null);
          tableActions.setScreen("setup");
        }
        showToast(localizeError(msg, live.current.lang) || TEXT[live.current.lang].error);
      }
    });

    socket.addEventListener("close", (ev) => {
      window.clearInterval(pingTimer);
      if (pingTimerRef.current === pingTimer) pingTimerRef.current = 0;
      if (socketRef.current !== socket) return;
      roomActions.setJoinPending(null);
      roomActions.setJoinRequests([]);
      if (waitingByCode) {
        socketRef.current = null;
        showToast(TEXT[live.current.lang].joinLost);
        return;
      }
      if (ev.code === 4003) {
        suppressReconnectRef.current = true;
        clearRoomSession();
        location.replace(appBasePath());
        return;
      }
      if (ev.code === 4001 || ev.code === 4002 || ev.reason === "Session resumed in another tab" || ev.reason === "Removed by host") {
        suppressReconnectRef.current = true;
        return;
      }
      if (suppressReconnectRef.current || !sessionStorage.getItem("court-room-id")) return;
      showToast(TEXT[live.current.lang].reconnecting, false);
      window.clearTimeout(reconnectTimerRef.current);
      const delayMs = computeReconnectDelayMs(reconnectAttemptRef.current);
      reconnectAttemptRef.current += 1;
      reconnectTimerRef.current = window.setTimeout(() => connectRoom("resume", {}), delayMs);
    });
  }, [
    clearRoomSession, showToast, setToast, resetMatchTracking, ensureLiveMedia, setSetupTab, roomActions, tableActions, live,
  ]);

  // Trigger an immediate resume attempt when browser connectivity recovers
  useEffect(() => {
    const onOnline = () => {
      if (suppressReconnectRef.current || !sessionStorage.getItem("court-room-id")) return;
      const sock = socketRef.current;
      if (sock && (sock.readyState === WebSocket.OPEN || sock.readyState === WebSocket.CONNECTING)) return;
      reconnectAttemptRef.current = 0;
      window.clearTimeout(reconnectTimerRef.current);
      connectRoom("resume", {});
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [connectRoom]);

  // Disconnect the room socket, stop its ping timer, and cancel any pending reconnect timer when the component unmounts
  useEffect(() => {
    return () => {
      window.clearTimeout(reconnectTimerRef.current);
      disposeSocketRef.current?.();
      disposeSocketRef.current = null;
    };
  }, []);

  const cancelJoin = useCallback(() => {
    const sock = socketRef.current;
    if (sock?.readyState === WebSocket.OPEN) sock.send(JSON.stringify({ type: "join-cancel" }));
    if (joinPending?.by === "code") {
      // Null first, so the close handler treats this socket as disposed.
      socketRef.current = null;
      sock?.close();
    }
    roomActions.setJoinPending(null);
  }, [joinPending, roomActions]);

  /** Takes back this device's seat after a reload. Returns false when neither the tab nor the link names a room. */
  const resumeRoom = useCallback(() => {
    const urlRoom = (new URL(location.href).searchParams.get("room") || "").trim().toUpperCase();
    const sessionRoom = (sessionStorage.getItem("court-room-id") || "").trim().toUpperCase();
    const destination = new URL(location.href);
    if(urlRoom && destination.searchParams.get("resume")==="member"){
      destination.searchParams.delete("resume");
      history.replaceState(null,"",destination);
      connectRoom("resume",{roomId:urlRoom,sessionToken:"member"});
      return true;
    }
    pruneSeats(urlRoom || sessionRoom);
    const sessionPlayer = sessionStorage.getItem("court-player-id");
    const sessionToken = sessionStorage.getItem("court-session-token");
    if (sessionRoom && sessionPlayer && sessionToken && /^[a-z0-9]+$/i.test(sessionRoom) && (!urlRoom || urlRoom === sessionRoom)) {
      roomActions.setRoomId(sessionRoom);
      roomActions.setMyId(sessionPlayer);
      connectRoom("resume", { roomId: sessionRoom, sessionToken });
      return true;
    }
    if (urlRoom && /^[a-z0-9]+$/i.test(urlRoom)) {
      const { playerId: savedPlayer, token: savedToken } = findSeat(urlRoom);
      if (savedPlayer && savedToken) {
        roomActions.setRoomId(urlRoom);
        roomActions.setMyId(savedPlayer);
        connectRoom("resume", { roomId: urlRoom, sessionToken: savedToken, soft: true });
      }
      return true;
    }
    return false;
  }, [connectRoom, roomActions]);

  /** Tells the server this player is leaving, closes the socket and forgets the seat. */
  const leaveRoom = useCallback(() => {
    window.clearTimeout(reconnectTimerRef.current);
    reconnectAttemptRef.current = 0;
    if (socketRef.current) {
      suppressReconnectRef.current = true;
      if (socketRef.current.readyState === WebSocket.OPEN) {
        try { socketRef.current.send(JSON.stringify({ type: "leave" })); } catch {}
      }
      socketRef.current.close();
      socketRef.current = null;
    }
    clearRoomSession();
  }, [clearRoomSession]);

  return { sendRoom, connectRoom, resumeRoom, cancelJoin, leaveRoom };
}
