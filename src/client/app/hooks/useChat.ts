import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type UIEvent } from "react";
import { playCue } from "../../audio/audio";
import type { ChatEntry } from "../model";
import type { LiveValues } from "./useLiveValues";
import type { SendRoom } from "./useRoomConnection";
import type { RoomActions } from "./useRoomState";

/** The chat drawer: receive sound, unread badge, auto-scroll, and the phone keyboard and scroll lock. */
export function useChat({ live, room, roomActions, sendRoom }: {
  live: LiveValues;
  room: { roomId: string | null; myId: string; chatMessages: ChatEntry[]; chatOpen: boolean };
  roomActions: RoomActions;
  sendRoom: SendRoom;
}) {
  const { roomId, myId, chatMessages, chatOpen } = room;
  const { setUnreadChat } = roomActions;
  const chatDrawerRef = useRef<HTMLElement | null>(null);
  const chatLogRef = useRef<HTMLDivElement | null>(null);
  const chatRoomRef = useRef<string | null>(null);
  const seenChatIdsRef = useRef<Set<string>>(new Set());
  const chatOpenRef = useRef(chatOpen);
  /** False while the player reads older messages, so a new one does not pull them away. */
  const atEndRef = useRef(true);
  const [hasNewBelow, setHasNewBelow] = useState(false);
  const lastEntry = chatMessages.at(-1);
  useLayoutEffect(() => {
    chatOpenRef.current = chatOpen;
  });

  useEffect(() => {
    if (chatRoomRef.current !== roomId) {
      // Messages from before this client was in the room are not new to it.
      chatRoomRef.current = roomId;
      seenChatIdsRef.current = new Set(chatMessages.map((entry) => entry.id));
      return;
    }
    if (!roomId) return;
    const incoming = chatMessages.filter((entry) => !seenChatIdsRef.current.has(entry.id));
    for (const entry of incoming) seenChatIdsRef.current.add(entry.id);
    const othersIncoming = incoming.filter((entry) => entry.playerId !== myId);
    if (othersIncoming.length > 0) {
      playCue("chatReceive", live.current.muted);
      if (!chatOpenRef.current) {
        setUnreadChat((count) => count + othersIncoming.length);
      }
    }
  }, [roomId, chatMessages, myId, live, setUnreadChat]);

  useEffect(() => {
    if (chatOpen) setUnreadChat(0);
    document.documentElement.classList.toggle("chat-lock", chatOpen);
    const drawer = chatDrawerRef.current;
    const syncViewport = () => {
      if (!drawer) return;
      const vv = window.visualViewport;
      if (!chatOpen || !vv || window.innerWidth > 680) {
        drawer.style.bottom = "";
        drawer.style.maxHeight = "";
        drawer.style.paddingBottom = "";
        return;
      }
      const layoutHeight = document.documentElement.clientHeight || window.innerHeight;
      const keyboardOffset = Math.max(0, layoutHeight - (vv.offsetTop + vv.height));
      drawer.style.bottom = `${Math.round(keyboardOffset)}px`;
      drawer.style.maxHeight = `${Math.max(210, Math.round(vv.height - 14))}px`;
      if (keyboardOffset > 40) drawer.style.paddingBottom = "10px";
      else drawer.style.paddingBottom = "";
      if (chatLogRef.current && atEndRef.current) chatLogRef.current.scrollTop = chatLogRef.current.scrollHeight;
    };
    syncViewport();
    // The keyboard sliding in fires these many times a frame.
    let frame = 0;
    const scheduleSync = () => {
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; syncViewport(); });
    };
    const vv = window.visualViewport;
    const listeners = new AbortController();
    const { signal } = listeners;
    if (chatOpen && vv) {
      vv.addEventListener("resize", scheduleSync, { signal });
      vv.addEventListener("scroll", scheduleSync, { signal });
      window.addEventListener("resize", scheduleSync, { signal });
    }
    return () => {
      cancelAnimationFrame(frame);
      document.documentElement.classList.remove("chat-lock");
      listeners.abort();
      if (drawer) {
        drawer.style.bottom = "";
        drawer.style.maxHeight = "";
        drawer.style.paddingBottom = "";
      }
    };
  }, [chatOpen, setUnreadChat]);

  const scrollToEnd = useCallback(() => {
    atEndRef.current = true;
    setHasNewBelow(false);
    if (chatLogRef.current) chatLogRef.current.scrollTop = chatLogRef.current.scrollHeight;
  }, []);

  useEffect(() => {
    scrollToEnd();
    const frame = requestAnimationFrame(scrollToEnd);
    return () => cancelAnimationFrame(frame);
  }, [chatOpen, scrollToEnd]);

  // Keyed on the message, not on the count: the log keeps the latest 40, so a full one stops growing.
  const lastId = lastEntry?.id;
  const lastIsMine = lastEntry?.playerId === myId;
  useEffect(() => {
    if (!lastId) return;
    if (!atEndRef.current && !lastIsMine) {
      setHasNewBelow(true);
      return;
    }
    scrollToEnd();
    const frame = requestAnimationFrame(scrollToEnd);
    return () => cancelAnimationFrame(frame);
  }, [lastId, lastIsMine, scrollToEnd]);

  const onChatScroll = useCallback((event: UIEvent<HTMLDivElement>) => {
    const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
    atEndRef.current = scrollHeight - scrollTop - clientHeight < 40;
    if (atEndRef.current) setHasNewBelow(false);
  }, []);

  /** For the "new messages" button, which disappears once used, so focus goes to the log. */
  const showNewestChat = useCallback(() => {
    scrollToEnd();
    chatLogRef.current?.focus({ preventScroll: true });
  }, [scrollToEnd]);

  /** Sends `draft` as a chat message and returns whether it went out, so the caller can clear its input. */
  const handleChatSubmit = useCallback((event: FormEvent<HTMLFormElement>, draft: string): boolean => {
    event.preventDefault();
    const text = draft.trim().slice(0, 140);
    if (!text || !roomId) return false;
    if (!sendRoom("chat", { text })) return false;
    playCue("chatSend", live.current.muted);
    return true;
  }, [roomId, sendRoom, live]);

  return { chatDrawerRef, chatLogRef, handleChatSubmit, onChatScroll, showNewestChat, chatHasNewBelow: hasNewBelow };
}
