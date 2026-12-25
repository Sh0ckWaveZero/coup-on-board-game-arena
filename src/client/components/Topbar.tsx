import { m } from "../../paraglide/messages";
import {
  BarChart3,
  BookOpen,
  Copy,
  Crown,
  Eye,
  Globe,
  HelpCircle,
  Menu,
  MessageCircle,
  Music2,
  Play,
  RefreshCw,
  Shuffle,
  Sparkles,
  Volume2,
  VolumeX,
  ZapOff,
} from "lucide-react";
import { playCue, setBgmEnabled, setSfxVolume } from "../audio/audio";
import { shuffleStyleName } from "../features/deal/ShufflePreview";
import { parseShuffleChoice, SHUFFLE_STYLES } from "../../shared/shuffle";
import { useAppView } from "../app/appView";

export function Topbar() {
  const {
    roomId, setupTab, screen, chatOpen, setChatOpen, unreadChat, setLang, muted, setMuted, bgmEnabled,
    setBgmOn, sfxVolume, setSfxVolumeState, bgmVolume, setBgmVolumeState, bgmTheme, setBgmThemeState,
    shuffleSetting, setShuffleSetting, setShowShufflePreview, isHost, reduceMotion, setReduceMotion, showToast,
    setShowProfile, setShowRules, setShowReference, t, audioMenuRef, gameMenuRef, confirmLeaveAndRestart, game,
    spectatorCount, roundNumber, copyInviteLink,
  } = useAppView();
  const online = Boolean(roomId) || setupTab === "create" || setupTab === "join" || screen === "lobby";
  const unreadLabel = unreadChat > 99 ? "99+" : unreadChat;
  const chatButton = roomId && (screen === "lobby" || screen === "game") && (
      <button
        type="button"
        className={`icon-button chat-topbar-btn${chatOpen ? " is-open" : ""}${unreadChat > 0 && !chatOpen ? " has-unread" : ""}`}
        aria-label={chatOpen ? m["app.close_chat"]() : m["app.unread_chat"]({ count: unreadLabel })}
        data-tooltip={m["app.room_chat"]()}
        aria-expanded={chatOpen}
        onClick={() => {
          if (audioMenuRef.current) audioMenuRef.current.open = false;
          setChatOpen((open) => !open);
        }}
      >
        <MessageCircle size={18} />
        {!chatOpen && (
          <span className={`unread-badge${unreadChat > 0 ? " is-unread" : " is-zero"}`}>
            {unreadLabel}
          </span>
        )}
      </button>
  );
  const audioMenu = (
    <details ref={audioMenuRef} name="topbar-menu" className="audio-settings">
      <summary className="icon-button" aria-label={m["app.audio_settings"]()} data-tooltip={m["app.audio_settings"]()}>
        {muted && !bgmEnabled ? <VolumeX size={18} /> : <Volume2 size={18} />}
      </summary>
      <div className="audio-settings__panel">
        <div className="audio-settings__row">
          <div className="audio-settings__label"><Volume2 size={15} /><span>{m["app.sound_effects"]()}</span></div>
          <button
            type="button"
            className="audio-settings__toggle"
            data-no-tap
            aria-pressed={!muted}
            onClick={() => {
              setMuted((value) => {
                const next = !value;
                if (!next) {
                  setSfxVolume(sfxVolume / 100);
                  playCue("tap", false);
                }
                return next;
              });
            }}
          >
            {muted ? m["app.off"]() : m["app.on"]()}
          </button>
        </div>
        <input
          type="range"
          min="0"
          max="100"
          value={sfxVolume}
          aria-label={m["app.sound_effects_volume"]()}
          onChange={(event) => setSfxVolumeState(Number(event.target.value))}
        />
        <div className="audio-settings__row">
          <div className="audio-settings__label"><Music2 size={15} /><span>{m["app.ambient_music"]()}</span></div>
          <button
            type="button"
            className="audio-settings__toggle"
            aria-pressed={bgmEnabled}
            onClick={() => {
              const enabled = !bgmEnabled;
              setBgmOn(enabled);
              setBgmEnabled(enabled);
            }}
          >
            {bgmEnabled ? m["app.on"]() : m["app.off"]()}
          </button>
        </div>
        <input
          type="range"
          min="0"
          max="100"
          value={bgmVolume}
          aria-label={m["app.ambient_music_volume"]()}
          onChange={(event) => setBgmVolumeState(Number(event.target.value))}
        />
        <div className="audio-settings__themes" role="group" aria-label={m["app.ambient_theme"]()}>
          <button
            type="button"
            className="audio-settings__toggle"
            aria-pressed={bgmTheme === "court"}
            onClick={() => setBgmThemeState("court")}
          >
            {m["app.bgm_theme_royal_court"]()}
          </button>
          <button
            type="button"
            className="audio-settings__toggle"
            aria-pressed={bgmTheme === "space"}
            onClick={() => setBgmThemeState("space")}
          >
            {m["app.bgm_theme_space"]()}
          </button>
        </div>
        <div className="audio-settings__shuffle">
          <label className="audio-settings__label" htmlFor="shuffle-setting"><Shuffle size={15} /><span>{m["shuffle.setting"]()}</span></label>
          <select
            id="shuffle-setting"
            value={roomId && !isHost && shuffleSetting !== "off" ? "random" : shuffleSetting}
            aria-describedby={roomId ? "shuffle-setting-note" : undefined}
            onChange={(event) => {
              const next = event.target.value === "off" ? "off" : parseShuffleChoice(event.target.value);
              localStorage.setItem("court-shuffle", next);
              setShuffleSetting(next);
            }}
          >
            <option value="random">{roomId && !isHost ? m["shuffle.host_choice"]() : m["app.random"]()}</option>
            {(!roomId || isHost) && SHUFFLE_STYLES.map((style) => <option key={style} value={style}>{shuffleStyleName(style)}</option>)}
            <option value="off">{m["app.off"]()}</option>
          </select>
          {(!roomId || isHost) && (
            <button
              type="button"
              className="audio-settings__toggle"
              disabled={reduceMotion || shuffleSetting === "off"}
              onClick={() => {
                if (audioMenuRef.current) audioMenuRef.current.open = false;
                setShowShufflePreview(true);
              }}
            >
              <Play size={12} /> {m["shuffle.preview"]()}
            </button>
          )}
          {(roomId || reduceMotion) && (
            <p id="shuffle-setting-note" className="field-hint">
              {reduceMotion ? m["shuffle.reduced_note"]() : isHost ? m["shuffle.host_note"]() : m["shuffle.guest_note"]()}
            </p>
          )}
        </div>
      </div>
    </details>
  );
  const rulesButton = (
    <button type="button" className="icon-button" onClick={() => setShowRules(true)} aria-label={t("rules")} data-tooltip={t("rules")}>
      <HelpCircle size={18} />
    </button>
  );
  const toggleMotion = () => {
    const next = !reduceMotion;
    setReduceMotion(next);
    showToast(next ? m["app.fx_toast_off"]() : m["app.fx_toast_on"](), false);
  };

  if (screen === "game" && game) {
    const fromMenu = (action: () => void) => () => {
      if (gameMenuRef.current) gameMenuRef.current.open = false;
      action();
    };
    return (
      <header className="topbar topbar--game">
        <div className="topbar__status">
          <button type="button" className="brand" data-no-tap aria-label={t("restart")} title={t("restart")} onClick={confirmLeaveAndRestart}>
            <span className="brand__sigil"><Crown size={20} /></span>
            <span className="brand__word topbar__wide">COUP<span>COURT OF ASHES</span></span>
          </button>
          <div className="topbar__stamps">
            <span className="turn-stamp">{t("turn")} {String(game.turnNumber).padStart(2, "0")}</span>
            {game.reformation && <span className="turn-stamp">Reformation</span>}
            {spectatorCount > 0 && (
              <span className="turn-stamp" title={m["app.spectators_watching"]()}>
                <Eye size={12} /> {spectatorCount}
              </span>
            )}
            {roomId && roundNumber > 1 && <span className="turn-stamp">{m["app.round_stamp"]({ round: roundNumber })}</span>}
            {game.botDifficulty === "hard" && <span className="turn-stamp">Smart AI</span>}
          </div>
        </div>
        <div className="topbar__right">
          {/* Wide screens show every menu entry as its own button; narrow ones fold them into the menu below. */}
          <div className="topbar__wide topbar__inline">
            {roomId && (
              <button type="button" className="icon-button" onClick={copyInviteLink} aria-label={t("copyLink")} data-tooltip={`${t("copyLink")} · ${roomId}`}>
                <Copy size={18} />
              </button>
            )}
            <button type="button" className="icon-button" onClick={() => setShowProfile(true)} aria-label={m["app.player_stats"]()} data-tooltip={m["app.player_stats"]()}>
              <BarChart3 size={18} />
            </button>
            <button type="button" className="icon-button" onClick={() => setLang((l) => (l === "en" ? "th" : "en"))} aria-label={m["app.lang_toggle_label"]()} data-tooltip={m["app.lang_toggle_title"]()}>
              {m["app.lang_badge"]()}
            </button>
            <button type="button" className="icon-button" aria-pressed={!reduceMotion} onClick={toggleMotion} aria-label={t("motion")}
              data-tooltip={reduceMotion ? m["app.fx_title_off"]() : m["app.fx_title_on"]()}>
              {reduceMotion ? <ZapOff size={18} /> : <Sparkles size={18} />}
            </button>
          </div>
          {chatButton}
          {audioMenu}
          <button type="button" className="icon-button" onClick={() => setShowReference(true)} aria-label={t("reference")} data-tooltip={t("reference")}>
            <BookOpen size={18} />
          </button>
          {rulesButton}
          {game.phase !== "finished" && (
            <button type="button" className="icon-button topbar__wide topbar__leave" onClick={confirmLeaveAndRestart} aria-label={t("restart")} data-tooltip={t("restart")}>
              <RefreshCw size={18} />
            </button>
          )}
          <details ref={gameMenuRef} name="topbar-menu" className="audio-settings topbar__narrow">
            <summary className="icon-button" aria-label={m["app.game_menu"]()}><Menu size={18} /></summary>
            <div className="audio-settings__panel game-menu">
              {roomId && (
                <button type="button" onClick={fromMenu(copyInviteLink)}><Copy size={16} />{t("copyLink")}<b>{roomId}</b></button>
              )}
              <button type="button" onClick={fromMenu(() => setShowProfile(true))}><BarChart3 size={16} />{m["app.player_stats"]()}</button>
              <button type="button" onClick={() => setLang((l) => (l === "en" ? "th" : "en"))}>
                <Globe size={16} />{m["app.lang_toggle_title"]()}<b>{m["app.lang_badge"]()}</b>
              </button>
              <button type="button" aria-pressed={reduceMotion} onClick={toggleMotion}>
                {reduceMotion ? <ZapOff size={16} /> : <Sparkles size={16} />}{t("motion")}<b>{reduceMotion ? m["app.on"]() : m["app.off"]()}</b>
              </button>
              {game.phase !== "finished" && (
                <button type="button" className="is-leave" onClick={fromMenu(confirmLeaveAndRestart)}><RefreshCw size={16} />{t("restart")}</button>
              )}
            </div>
          </details>
        </div>
      </header>
    );
  }

  return (
    <header className="topbar">
      <button type="button" className="brand" data-no-tap onClick={confirmLeaveAndRestart}>
        <span className="brand__sigil"><Crown size={20} /></span>
        <span className="brand__word">COUP<span>COURT OF ASHES</span></span>
      </button>
      <div className="topbar__right">
        <span className="table-chip"><i className="live-dot" />{online ? t("online") : t("local")}</span>
        {chatButton}
        <button type="button" className="icon-button" onClick={() => setLang((l) => (l === "en" ? "th" : "en"))} aria-label={m["app.lang_toggle_label"]()} data-tooltip={m["app.lang_toggle_title"]()}>
          {m["app.lang_badge"]()}
        </button>
        {audioMenu}
        <button
          type="button"
          className="icon-button"
          aria-pressed={!reduceMotion}
          onClick={toggleMotion}
          aria-label={t("motion")}
          data-tooltip={reduceMotion
            ? m["app.fx_title_off"]()
            : m["app.fx_title_on"]()}
        >
          {reduceMotion ? <ZapOff size={18} /> : <Sparkles size={18} />}
        </button>
        <button
          type="button"
          className="icon-button"
          onClick={() => setShowProfile(true)}
          aria-label={m["app.player_stats"]()}
          data-tooltip={m["app.player_stats"]()}
        >
          <BarChart3 size={18} />
        </button>
        {rulesButton}
      </div>
    </header>
  );
}
