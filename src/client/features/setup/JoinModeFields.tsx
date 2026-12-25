import { m } from "../../../paraglide/messages";
import { Eye, RefreshCw } from "lucide-react";
import { useAppView } from "../../app/appView";

export function JoinModeFields() {
  const {
    setupTab, publicRooms, loadingPublicRooms, name, roomCodeInput, setRoomCodeInput, t, showToast,
    fetchPublicRooms, connectRoom,
  } = useAppView();
  return (
    <div className="mode-fields__set" aria-hidden={setupTab !== "join"} inert={setupTab !== "join"}>
      <div className="field-group">
        <label className="field-label" htmlFor="roomCode">{t("roomCode")}</label>
        <div className="join-code-row">
          <input
            id="roomCode"
            maxLength={8}
            autoCapitalize="characters"
            placeholder={t("roomPlaceholder")}
            value={roomCodeInput}
            onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
            required={setupTab === "join"}
          />
          <button
            type="button"
            className="button button--quiet join-spectate-btn"
            onClick={() => {
              const code = roomCodeInput.trim().toUpperCase();
              if (!code) return showToast(t("joinError"));
              const specName = name.trim().slice(0, 22) || m["app.spectator_default_name"]();
              connectRoom("spectate", { name: specName, roomCode: code });
            }}
          >
            <Eye size={15} /> {m["app.spectate"]()}
          </button>
        </div>
      </div>

      <div className="public-rooms">
        <div className="public-rooms__head">
          <span className="field-label">{m["app.public_rooms"]()}</span>
          <button
            type="button"
            className="public-rooms__refresh"
            onClick={() => void fetchPublicRooms()}
            disabled={loadingPublicRooms}
            aria-label={m["app.refresh_rooms"]()}
          >
            <RefreshCw size={13} className={loadingPublicRooms ? "is-spinning" : ""} />
            <span>{m["app.refresh"]()}</span>
          </button>
        </div>
        {publicRooms.length === 0 ? (
          <p className="public-rooms__empty">
            {loadingPublicRooms
              ? m["app.public_rooms_loading"]()
              : m["app.public_rooms_empty"]()}
          </p>
        ) : (
          <ul className="public-rooms__list">
            {publicRooms.map((room) => (
              <li key={room.roomId} className="public-room-item">
                <div className="public-room-item__info">
                  <strong>
                    <span>{room.roomId}</span> · {room.hostName}
                  </strong>
                  <small>
                    {m["app.room_player_count"]({ count: room.playerCount, max: room.maxPlayers })} · {room.reformation ? "Reformation" : "Classic"} · {room.botDifficulty === "hard" ? m["app.bot_hard_short"]() : m["app.bot_std_short"]()}
                    {room.spectatorCount > 0 ? ` · ${m["app.room_spectator_count"]({ count: room.spectatorCount })}` : ""}
                  </small>
                </div>
                <div className="public-room-item__actions">
                  {room.playerCount < room.maxPlayers && (
                    <button
                      type="button"
                      className="button button--secondary"
                      onClick={() => {
                        const cleanName = name.trim().slice(0, 22);
                        if (!cleanName) {
                          setRoomCodeInput(room.roomId);
                          return showToast(t("namePlaceholder"));
                        }
                        connectRoom("join", { name: cleanName, roomCode: room.roomId });
                      }}
                    >
                      {m["app.join"]()}
                    </button>
                  )}
                  {(room.status === "playing" || room.playerCount >= room.maxPlayers) && (
                    <button
                      type="button"
                      className="button button--quiet"
                      onClick={() => {
                        const specName = name.trim().slice(0, 22) || m["app.spectator_default_name"]();
                        connectRoom("spectate", { name: specName, roomCode: room.roomId });
                      }}
                    >
                      <Eye size={13} /> {m["app.watch"]()}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
