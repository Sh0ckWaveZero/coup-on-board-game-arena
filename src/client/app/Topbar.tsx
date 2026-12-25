import { m } from "../../paraglide/messages";
import { BarChart3, BookOpen, Copy, Crown, Eye, Globe, HelpCircle, Menu, MessageCircle, RefreshCw, Sparkles, ZapOff } from "lucide-react";
import type { GameView } from "../../shared/engine";
import { AudioMenu } from "./AudioMenu";
import { useAppView } from "./appView";

export function Topbar() {
  const { screen, game } = useAppView();
  return screen === "game" && game ? <GameTopbar game={game} /> : <MenuTopbar />;
}

function MenuTopbar() {
  const { roomId, setupTab, screen, t, confirmLeaveAndRestart } = useAppView();
  const online = Boolean(roomId) || setupTab === "create" || setupTab === "join" || screen === "lobby";
  return (
    <header className="topbar">
      <button type="button" className="brand" data-no-tap onClick={confirmLeaveAndRestart}>
        <span className="brand__sigil"><Crown size={20} /></span>
        <span className="brand__word">COUP<span>COURT OF ASHES</span></span>
      </button>
      <div className="topbar__right">
        <span className="table-chip"><i className="live-dot" />{online ? t("online") : t("local")}</span>
        <ChatButton />
        <LanguageButton />
        <AudioMenu />
        <MotionButton />
        <ProfileButton />
        <RulesButton />
      </div>
    </header>
  );
}

function GameTopbar({ game }: { game: GameView }) {
  const { t, confirmLeaveAndRestart, setShowReference } = useAppView();
  return (
    <header className="topbar topbar--game">
      <div className="topbar__status">
        <button type="button" className="brand" data-no-tap aria-label={t("restart")} title={t("restart")} onClick={confirmLeaveAndRestart}>
          <span className="brand__sigil"><Crown size={20} /></span>
          <span className="brand__word topbar__wide">COUP<span>COURT OF ASHES</span></span>
        </button>
        <GameStamps game={game} />
      </div>
      <div className="topbar__right">
        {/* Wide screens show every menu entry as its own button; narrow ones fold them into the menu below. */}
        <div className="topbar__wide topbar__inline">
          <InviteButton />
          <ProfileButton />
          <LanguageButton />
          <MotionButton />
        </div>
        <ChatButton />
        <AudioMenu />
        <button type="button" className="icon-button" onClick={() => setShowReference(true)} aria-label={t("reference")} data-tooltip={t("reference")}>
          <BookOpen size={18} />
        </button>
        <RulesButton />
        {game.phase !== "finished" && (
          <button type="button" className="icon-button topbar__wide topbar__leave" onClick={confirmLeaveAndRestart} aria-label={t("restart")} data-tooltip={t("restart")}>
            <RefreshCw size={18} />
          </button>
        )}
        <GameMenu finished={game.phase === "finished"} />
      </div>
    </header>
  );
}

function GameStamps({ game }: { game: GameView }) {
  const { t, roomId, spectatorCount, roundNumber } = useAppView();
  return (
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
  );
}

/** The narrow-screen menu that holds what wide screens show as separate buttons. */
function GameMenu({ finished }: { finished: boolean }) {
  const { t, roomId, reduceMotion, gameMenuRef, copyInviteLink, confirmLeaveAndRestart, setShowProfile } = useAppView();
  const toggleLanguage = useLanguageToggle();
  const toggleMotion = useMotionToggle();
  const fromMenu = (action: () => void) => () => {
    if (gameMenuRef.current) gameMenuRef.current.open = false;
    action();
  };
  return (
    <details ref={gameMenuRef} name="topbar-menu" className="audio-settings topbar__narrow">
      <summary className="icon-button" aria-label={m["app.game_menu"]()}><Menu size={18} /></summary>
      <div className="audio-settings__panel game-menu">
        {roomId && (
          <button type="button" onClick={fromMenu(copyInviteLink)}><Copy size={16} />{t("copyLink")}<b>{roomId}</b></button>
        )}
        <button type="button" onClick={fromMenu(() => setShowProfile(true))}><BarChart3 size={16} />{m["app.player_stats"]()}</button>
        <button type="button" onClick={toggleLanguage}>
          <Globe size={16} />{m["app.lang_toggle_title"]()}<b>{m["app.lang_badge"]()}</b>
        </button>
        <button type="button" aria-pressed={reduceMotion} onClick={toggleMotion}>
          {reduceMotion ? <ZapOff size={16} /> : <Sparkles size={16} />}{t("motion")}<b>{reduceMotion ? m["app.on"]() : m["app.off"]()}</b>
        </button>
        {!finished && (
          <button type="button" className="is-leave" onClick={fromMenu(confirmLeaveAndRestart)}><RefreshCw size={16} />{t("restart")}</button>
        )}
      </div>
    </details>
  );
}

function useLanguageToggle() {
  const { setLang } = useAppView();
  return () => setLang((l) => (l === "en" ? "th" : "en"));
}

function useMotionToggle() {
  const { reduceMotion, setReduceMotion, showToast } = useAppView();
  return () => {
    const next = !reduceMotion;
    setReduceMotion(next);
    showToast(next ? m["app.fx_toast_off"]() : m["app.fx_toast_on"](), false);
  };
}

function ChatButton() {
  const { roomId, screen, chatOpen, setChatOpen, unreadChat, audioMenuRef } = useAppView();
  if (!roomId || (screen !== "lobby" && screen !== "game")) return null;
  const unreadLabel = unreadChat > 99 ? "99+" : unreadChat;
  return (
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
}

function InviteButton() {
  const { roomId, copyInviteLink, t } = useAppView();
  if (!roomId) return null;
  return (
    <button type="button" className="icon-button" onClick={copyInviteLink} aria-label={t("copyLink")} data-tooltip={`${t("copyLink")} · ${roomId}`}>
      <Copy size={18} />
    </button>
  );
}

function ProfileButton() {
  const { setShowProfile } = useAppView();
  return (
    <button type="button" className="icon-button" onClick={() => setShowProfile(true)} aria-label={m["app.player_stats"]()} data-tooltip={m["app.player_stats"]()}>
      <BarChart3 size={18} />
    </button>
  );
}

function LanguageButton() {
  const toggleLanguage = useLanguageToggle();
  return (
    <button type="button" className="icon-button" onClick={toggleLanguage} aria-label={m["app.lang_toggle_label"]()} data-tooltip={m["app.lang_toggle_title"]()}>
      {m["app.lang_badge"]()}
    </button>
  );
}

function MotionButton() {
  const { reduceMotion, t } = useAppView();
  const toggleMotion = useMotionToggle();
  return (
    <button type="button" className="icon-button" aria-pressed={!reduceMotion} onClick={toggleMotion} aria-label={t("motion")}
      data-tooltip={reduceMotion ? m["app.fx_title_off"]() : m["app.fx_title_on"]()}>
      {reduceMotion ? <ZapOff size={18} /> : <Sparkles size={18} />}
    </button>
  );
}

function RulesButton() {
  const { setShowRules, t } = useAppView();
  return (
    <button type="button" className="icon-button" onClick={() => setShowRules(true)} aria-label={t("rules")} data-tooltip={t("rules")}>
      <HelpCircle size={18} />
    </button>
  );
}
