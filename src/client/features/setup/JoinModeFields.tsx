import { m } from "../../../paraglide/messages";
import { Eye, RefreshCw } from "lucide-react";
import { useAppView } from "../../app/appView";
import { FieldError } from "./FieldError";
import { useFieldError } from "./useFieldError";
import { useRoomEntry } from "./useRoomEntry";

export function JoinModeFields() {
  const { setupTab, publicRooms, loadingPublicRooms, roomCodeInput, setRoomCodeInput, t } = useAppView();
  const { spectate, spectateByCode, joinPublic, refreshRooms } = useRoomEntry();
  const { error, errorId, fieldProps } = useFieldError("roomCode");
  return (
    <div className="mode-fields__set" aria-hidden={setupTab !== "join"} inert={setupTab !== "join"}>
      <div className="field-group">
        <label className="field-label" htmlFor="roomCode">{t("roomCode")}</label>
        <div className="join-code-row">
          <input
            id="roomCode"
            name="roomCode"
            maxLength={8}
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            placeholder={t("roomPlaceholder")}
            value={roomCodeInput}
            onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
            required={setupTab === "join"}
            {...fieldProps}
          />
          <button
            type="button"
            className="button button--quiet join-spectate-btn"
            onClick={spectateByCode}
          >
            <Eye size={15} /> {m["app.spectate"]()}
          </button>
        </div>
        <FieldError id={errorId} text={error} />
      </div>

      <div className="public-rooms">
        <div className="public-rooms__head">
          <span className="field-label">{m["app.public_rooms"]()}</span>
          <button
            type="button"
            className="public-rooms__refresh"
            onClick={refreshRooms}
            aria-disabled={loadingPublicRooms}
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
          <ul role="list" className="public-rooms__list">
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
                      onClick={() => joinPublic(room.roomId)}
                    >
                      {m["app.join"]()}<span className="visually-hidden"> {room.roomId} · {room.hostName}</span>
                    </button>
                  )}
                  {(room.status === "playing" || room.playerCount >= room.maxPlayers) && (
                    <button
                      type="button"
                      className="button button--quiet"
                      onClick={() => spectate(room.roomId)}
                    >
                      <Eye size={13} /> {m["app.watch"]()}<span className="visually-hidden"> {room.roomId} · {room.hostName}</span>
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
