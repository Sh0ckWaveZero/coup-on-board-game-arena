import { m } from "../../../paraglide/messages";
import { ArrowRight, Copy, Crown, Eye, Globe, Lock, X } from "lucide-react";
import { MediaStrip } from "../media/MediaStrip";
import { ToastMessage } from "../../components/ToastMessage";
import { useAppView } from "../../app/appView";
import { appBasePath } from "../../app/model";
import { RoomUtilities } from "./RoomUtilities";
import { ChoicePill } from "../../components/ChoicePill";

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join("").toUpperCase() || "?";
}

export function LobbyScreen() {
  const {
    lang, screen, roomId, myId, isHost, isSpectator, livekitEnabled, chatSheetOpen, lobby, setShowRules, media, t, sendRoom,
    restartGame, handleToggleCamera, handleToggleMic, copyInviteLink,
  } = useAppView();
  if (screen !== "lobby" || !lobby) return null;
  return (
    <main id="main-content" className="page-shell lobby-shell" tabIndex={-1} inert={chatSheetOpen}>
      <div className="screen-heading">
        <div>
          <p className="eyebrow">{t("online")} · {t("waitingPlayers")}</p>
          <h1>{t("crown")}</h1>
          <p>{t("invite")}</p>
        </div>
        <span className="room-code">{lobby.roomId}</span>
      </div>

      <section className="lobby-panel">
        <div className="lobby-panel__top">
          <div>
            <span className="panel-kicker__label">{t("roomCode")}</span>
            <p className="invite-link">
              {`${location.origin}${appBasePath()}?room=${encodeURIComponent(lobby.roomId)}`}
            </p>
          </div>
          <div className="lobby-panel__actions">
            <button type="button" className="button button--quiet" onClick={copyInviteLink}>
              <Copy size={15} /> {t("copyLink")}
            </button>
            <button type="button" className="button button--quiet lobby-cancel-btn" onClick={restartGame}>
              <X size={15} /> {t("cancel")}
            </button>
          </div>
        </div>

        {isSpectator && (
          <div className="spectator-banner">
            <span><Eye size={15} /> {m["app.lobby_spectator_notice"]()}</span>
            {lobby.players.length < 10 && (
              <button type="button" className="button button--primary" onClick={() => sendRoom("join-as-player")}>
                {m["app.join_as_player"]()} <ArrowRight size={14} />
              </button>
            )}
          </div>
        )}

        {!isSpectator && (
          <MediaStrip
            players={lobby.players}
            myId={myId}
            lang={lang}
            livekitEnabled={livekitEnabled}
            media={media}
            onToggleCamera={() => void handleToggleCamera()}
            onToggleMic={() => void handleToggleMic()}
          />
        )}
        <ToastMessage />

        <LobbySeats />

        {isHost && lobby.players.length < 10 && (
          <div className="lobby-bot-bar">
            <button
              type="button"
              className="button button--quiet"
              onClick={() => { sendRoom("add-bot"); }}
            >
              + {m["app.add_bot"]()} ({lobby.players.length}/10)
            </button>
          </div>
        )}

        <LobbyControls />
        {lobby.players.length < 2 && <p className="field-hint">{t("needPlayers")}</p>}
        {roomId && <RoomUtilities />}
      </section>

      <footer className="page-footer">
        <span>{t("poweredBy")}</span>
        <button type="button" className="text-button" onClick={() => setShowRules(true)}>{t("openRules")}</button>
      </footer>
    </main>
  );
}

function LobbySeats() {
  const { lobby, isHost, sendRoom, t } = useAppView();
  if (!lobby) return null;
  return (
    <div className="lobby-grid">
      {Array.from({ length: 10 }, (_, i) => {
        const player = lobby.players[i];
        const canManage = isHost && Boolean(player) && !player!.isHost;
        return (
          <article key={i} className={`lobby-seat ${player ? "is-filled" : "is-open"}`}>
            <span className="seat-number">0{i + 1}</span>
            {canManage && player && (
              <div className="lobby-seat__actions">
                {!player.isBot && (
                  <button
                    type="button"
                    className="lobby-seat__btn"
                    data-tooltip={m["app.make_host"]()}
                    aria-label={m["app.make_host_named"]({ name: player.name })}
                    onClick={() => sendRoom("transfer-host", { targetId: player.id })}
                  >
                    <Crown size={13} />
                  </button>
                )}
                <button
                  type="button"
                  className="lobby-seat__btn is-danger"
                  data-tooltip={m["app.remove_player"]()}
                  aria-label={m["app.remove_player_named"]({ name: player.name })}
                  onClick={() => sendRoom("remove-player", { targetId: player.id })}
                >
                  <X size={13} />
                </button>
              </div>
            )}
            <span className="seat-monogram">{player ? initials(player.name) : "·"}</span>
            <strong>{player ? player.name : t("available")}</strong>
            <small>{player?.isHost ? t("host") : player?.isBot ? "BOT" : player ? t("ready") : t("waitingTag")}</small>
          </article>
        );
      })}
    </div>
  );
}

function LobbyControls() {
  const { lobby, lobbyFirstId, setLobbyFirstId, isHost, sendRoom, t, isSpectator, shuffleChoice } = useAppView();
  if (!lobby) return null;
  return (
    <div className="lobby-controls">
      <div className="field-group">
        <span id="lobby-first-turn-label" className="field-label">{t("chooseFirst")}</span>
        <div className="choice-pills" role="group" aria-labelledby="lobby-first-turn-label">
          <ChoicePill
            selected={lobbyFirstId === "random"}
            disabled={!isHost}
            onClick={() => setLobbyFirstId("random")}
          >
            {m["app.random"]()}
          </ChoicePill>
          {lobby.players.map((player) => (
            <ChoicePill
              key={player.id}
              selected={player.id === lobbyFirstId}
              disabled={!isHost}
              onClick={() => setLobbyFirstId(player.id)}
            >
              {player.name}
            </ChoicePill>
          ))}
        </div>
      </div>
      <LobbyRuleSettings />
      <LobbyTimerSettings />
      <LobbyVisibilitySettings />
      {isHost ? (
        <button
          type="button"
          className="button button--primary"
          disabled={lobby.players.length < 2}
          onClick={() => sendRoom("start", {
            firstPlayerId: lobbyFirstId,
            turnTimeoutSec: lobby.turnTimeoutSec ?? 45,
            reformation: Boolean(lobby.reformation),
            botDifficulty: lobby.botDifficulty ?? "normal",
            shuffle: shuffleChoice,
          })}
        >
          {t("hostStart")} <ArrowRight size={16} />
        </button>
      ) : (
        <p className="waiting-note"><i className="live-dot" />{isSpectator ? m["app.waiting_for_host_start"]() : t("waitingPlayers")}</p>
      )}
    </div>
  );
}

function LobbyRuleSettings() {
  const { lobby, isHost, sendRoom } = useAppView();
  if (!lobby) return null;
  return (
    <div className="field-group">
      <span className="field-label">{m["app.expansion_mode"]()}</span>
      <div className="choice-pills" role="group" aria-label={m["app.choose_game_mode"]()}>
        {[false, true].map((enabled) => (
          <ChoicePill
            key={String(enabled)}
            selected={Boolean(lobby.reformation) === enabled}
            disabled={!isHost}
            onClick={() => sendRoom("room-settings", { reformation: enabled })}
          >
            {enabled ? "Reformation" : "Classic"}
          </ChoicePill>
        ))}
      </div>
      <p className="field-hint">
        {lobby.reformation
          ? m["app.reformation_enabled_hint"]()
          : m["app.classic_rules_hint"]()}
      </p>
    </div>
  );
}

function LobbyTimerSettings() {
  const { lobby, isHost, sendRoom } = useAppView();
  if (!lobby) return null;
  return (
    <div className="field-group">
      <span id="lobby-timer-label" className="field-label">{m["app.turn_timer"]()}</span>
      <div className="choice-pills" role="group" aria-labelledby="lobby-timer-label">
        {[15, 25, 45, 60, 0].map((seconds) => {
          const currentSeconds = lobby.turnTimeoutSec ?? 45;
          return (
            <ChoicePill
              key={seconds}
              selected={currentSeconds === seconds}
              disabled={!isHost}
              onClick={() => sendRoom("room-settings", { turnTimeoutSec: seconds })}
            >
              {seconds === 0 ? m["app.turn_timer_off"]() : m["app.turn_timer_seconds"]({ seconds })}
            </ChoicePill>
          );
        })}
      </div>
    </div>
  );
}

function LobbyVisibilitySettings() {
  const { lobby, isHost, sendRoom } = useAppView();
  if (!lobby) return null;
  return (
    <div className="field-group">
      <span id="lobby-visibility-label" className="field-label">{m["app.visibility_and_bot_ai"]()}</span>
      <div className="choice-pills" role="group" aria-labelledby="lobby-visibility-label">
        <ChoicePill
          selected={!lobby.isPublic}
          disabled={!isHost}
          onClick={() => sendRoom("room-settings", { isPublic: false })}
        >
          <Lock size={12} /> {m["app.private"]()}
        </ChoicePill>
        <ChoicePill
          selected={Boolean(lobby.isPublic)}
          disabled={!isHost}
          onClick={() => sendRoom("room-settings", { isPublic: true })}
        >
          <Globe size={12} /> {m["app.public"]()}
        </ChoicePill>
        <ChoicePill
          selected={(lobby.botDifficulty ?? "normal") === "normal"}
          disabled={!isHost}
          onClick={() => sendRoom("room-settings", { botDifficulty: "normal" })}
        >
          {m["app.bot_std_short"]()}
        </ChoicePill>
        <ChoicePill
          selected={lobby.botDifficulty === "hard"}
          disabled={!isHost}
          onClick={() => sendRoom("room-settings", { botDifficulty: "hard" })}
        >
          {m["app.bot_hard_short"]()}
        </ChoicePill>
      </div>
    </div>
  );
}
