import { useEffect, useState } from "react";
import { m } from "../../../paraglide/messages";
import { MessageCircle, Send, X } from "lucide-react";
import { useAppView } from "../../app/appView";

export function ChatDrawer() {
  const { screen, roomId, chatMessages, chatOpen, setChatOpen, chatDrawerRef, handleChatSubmit } = useAppView();
  // The draft lives here so a keystroke re-renders the chat alone, not every screen that reads the app view.
  const [chatDraft, setChatDraft] = useState("");
  // A draft belongs to one room: it is dropped when the room changes, as the session reset used to do.
  useEffect(() => {
    setChatDraft("");
  }, [roomId]);
  if (!roomId || screen === "setup") return null;
  return (
    <>
      {chatOpen && (
        <div
          className="chat-backdrop"
          aria-hidden="true"
          onClick={() => setChatOpen(false)}
        />
      )}
      <aside
        ref={chatDrawerRef}
        className="room-card room-chat chat-drawer"
        data-open={chatOpen}
        aria-label={m["app.room_chat"]()}
      >
        <div className="room-card__heading">
          <div><MessageCircle size={16} /><h2>{m["app.room_chat"]()}</h2></div>
          <div className="room-chat__head-right">
            <span>{chatMessages.length}/40</span>
            <button
              type="button"
              className="icon-button chat-drawer__close"
              aria-label={m["app.close_chat"]()}
              onClick={() => setChatOpen(false)}
            >
              <X size={16} />
            </button>
          </div>
        </div>
        <ChatMessageList />
        <form className="room-chat__form" onSubmit={(event) => { if (handleChatSubmit(event, chatDraft)) setChatDraft(""); }}>
          <label className="sr-only" htmlFor="room-chat-input">{m["app.chat_message"]()}</label>
          <input
            id="room-chat-input"
            value={chatDraft}
            maxLength={140}
            onChange={(event) => setChatDraft(event.target.value)}
            placeholder={m["app.chat_placeholder"]()}
          />
          <button
            type="submit"
            className="button button--primary"
            data-no-tap
            disabled={!chatDraft.trim()}
            aria-label={m["app.send_message"]()}
          >
            <Send size={15} />
          </button>
        </form>
      </aside>
    </>
  );
}

function ChatMessageList() {
  const { myId, roomHostId, chatMessages, chatLogRef, t } = useAppView();
  return (
    <div
      className="room-chat__messages"
      ref={chatLogRef}
      role="log"
      aria-live="polite"
      aria-relevant="additions"
    >
      {chatMessages.length === 0 ? (
        <p className="room-chat__empty">{m["app.chat_empty"]()}</p>
      ) : chatMessages.map((entry, idx) => {
        const mine = entry.playerId === myId;
        const prev = idx > 0 ? chatMessages[idx - 1] : undefined;
        const grouped = Boolean(prev && prev.playerId === entry.playerId && entry.ts - prev.ts < 90_000);
        const isSenderHost = Boolean(roomHostId && entry.playerId === roomHostId);
        return (
          <div
            key={entry.id}
            className={`chat-row ${mine ? "is-mine" : "is-other"}${grouped ? " is-grouped" : ""}`}
          >
            {!grouped && (
              <div className="chat-meta">
                <b className="chat-author">{mine ? t("you") : entry.playerName}</b>
                {!mine && isSenderHost && <span className="chat-host-tag">HOST</span>}
                {entry.isSpectator && <span className="chat-spec-tag">{m["app.chat_spectator_tag"]()}</span>}
              </div>
            )}
            <div className="chat-bubble">{entry.text}</div>
          </div>
        );
      })}
    </div>
  );
}
