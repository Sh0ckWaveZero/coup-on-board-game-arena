import { m } from "../paraglide/messages";
import { Suspense, type CSSProperties } from "react";
import "./styles/fonts.css";
import { X } from "lucide-react";
import { REFORMATION_ROLE_IDS, ROLE_IDS, ROLES } from "../shared/engine";
import { CardInspectModal } from "./components/CardInspectModal";
import { ShufflePreview } from "./features/deal/ShufflePreview";
import { ModalDialog } from "./components/ModalDialog";
import { GameScreen, ProfileModal, RulesModal } from "./app/lazyScreens";
import { useIdlePrefetch } from "./app/hooks/useIdlePrefetch";
import { RoleInsignia } from "./components/RoleCard";
import { resetPlayerStats } from "./lib/stats";
import { roleColor } from "./lib/theme";
import { useAppView, AppViewContext, useAppViewModel } from "./app/appView";
import { Announcements } from "./app/Announcements";
import { AboveModals } from "./components/AboveModals";
import { Topbar } from "./app/Topbar";
import { SetupScreen } from "./features/setup/SetupScreen";
import { LobbyScreen } from "./features/lobby/LobbyScreen";
import { ChatDrawer } from "./features/chat/ChatDrawer";

export function App() {
  const appView = useAppViewModel();
  useIdlePrefetch();
  return (
    <AppViewContext.Provider value={appView}>
      <AppContent />
    </AppViewContext.Provider>
  );
}

function AppContent() {
  const { reduceMotion, assassinationImpactId, setAssassinationImpactId } = useAppView();
  return (
    <>
      {assassinationImpactId > 0 && !reduceMotion && (
        <div
          key={assassinationImpactId}
          className="assassination-impact"
          aria-hidden="true"
          onAnimationEnd={() => setAssassinationImpactId((id) => (id === assassinationImpactId ? 0 : id))}
        />
      )}
      <Topbar />

      <SetupScreen />
      <LobbyScreen />
      <GameRoute />
      <AppDialogs />
      <LeaveDialog />
      <JoinApprovals />
      <Announcements />
      <ChatDrawer />
    </>
  );
}

function LeaveDialog() {
  const { leavePending, setLeavePending, roomId, restartGame, t } = useAppView();
  if (!leavePending) return null;
  const cancel = () => setLeavePending(false);
  return (
    <ModalDialog className="card-dialog-modal join-wait-modal is-entering" labelledBy="leave-title" layer="top" onDismiss={cancel}>
      <h2 id="leave-title" className="join-wait-modal__title">
        {roomId ? m["app.confirm_leave_room"]() : m["app.confirm_leave_match"]()}
      </h2>
      <div className="choice-pills">
        <button type="button" className="button button--quiet" onClick={cancel}>{t("cancel")}</button>
        <button type="button" className="button button--primary" onClick={restartGame}>{t("restart")}</button>
      </div>
    </ModalDialog>
  );
}

function JoinApprovals() {
  const { joinPending, joinRequests, cancelJoin, sendRoom, t } = useAppView();
  const waitTitle = t(joinPending?.forGame ? "joinWaitingGame" : "joinWaiting");
  const waitHint = t(joinPending?.forGame ? "joinWaitingGameHint" : "joinWaitingHint");
  return (
    <>
      {joinPending?.by === "code" && (
        <ModalDialog className="card-dialog-modal join-wait-modal is-entering" labelledBy="join-wait-title" onEscape={cancelJoin}>
          <h2 id="join-wait-title" className="join-wait-modal__title"><i className="live-dot" /><span role="status">{waitTitle}</span></h2>
          <p>{waitHint}</p>
          <button type="button" className="button button--quiet" onClick={cancelJoin}>{t("cancel")}</button>
        </ModalDialog>
      )}

      {joinRequests.length > 0 && (
        <AboveModals className="join-requests">
          {joinRequests.map((request) => (
            <section key={request.requestId} className="join-request-card">
              <p><strong>{request.name}</strong> {t("joinAsks")}</p>
              <div className="join-request-card__actions">
                <button type="button" className="button button--primary" onClick={() => sendRoom("join-respond", { requestId: request.requestId, approve: true })}>
                  {t("approve")}<span className="visually-hidden"> {request.name}</span>
                </button>
                <button type="button" className="button button--secondary" onClick={() => sendRoom("join-respond", { requestId: request.requestId, approve: false })}>
                  {t("deny")}<span className="visually-hidden"> {request.name}</span>
                </button>
              </div>
            </section>
          ))}
        </AboveModals>
      )}
    </>
  );
}

/** Asks for the table's code only once there is a table to draw. */
function GameRoute() {
  const { screen, game } = useAppView();
  return screen === "game" && game ? <Suspense fallback={null}><GameScreen /></Suspense> : null;
}

function AppDialogs() {
  const {
    lang, muted, shuffleChoice, showShufflePreview, setShowShufflePreview, reduceMotion, soloReformation,
    gyroEnabled, setGyroEnabled, gyroGranted, setGyroGranted, name, lobby, playerStats, setPlayerStats, showProfile,
    setShowProfile, game, inspectRole, setInspectRole, showRules, setShowRules, showReference, setShowReference, t,
    showReformationRules,
  } = useAppView();
  return (
    <>
      {showShufflePreview && (
        <ShufflePreview choice={shuffleChoice} muted={muted} onClose={() => setShowShufflePreview(false)} />
      )}

      {inspectRole && (
        <CardInspectModal
          role={inspectRole}
          roles={game?.reformation || lobby?.reformation || soloReformation ? REFORMATION_ROLE_IDS : ROLE_IDS}
          lang={lang}
          reformation={Boolean(game?.reformation || lobby?.reformation || soloReformation)}
          reduceMotion={reduceMotion}
          gyroEnabled={gyroEnabled}
          gyroGranted={gyroGranted}
          // In a match you look up the one card you tapped; browsing the whole set belongs to the menu.
          onSelectRole={game ? undefined : setInspectRole}
          onGyroReady={() => {
            setGyroGranted(true);
            setGyroEnabled(true);
          }}
          inspectLabel={t("inspectCard")}
          closeLabel={t("closeCard")}
          onClose={() => setInspectRole(null)}
        />
      )}

      {showProfile && (
        <Suspense fallback={null}>
          <ProfileModal
            stats={playerStats}
            playerName={name.trim()}
            lang={lang}
            onReset={() => setPlayerStats(resetPlayerStats())}
            onClose={() => setShowProfile(false)}
          />
        </Suspense>
      )}

      {showReference && (
        <ModalDialog className="card-dialog-modal reference-modal is-entering" labelledBy="reference-modal-title" onDismiss={() => setShowReference(false)}>
            <button type="button" className="card-viewer__close" onClick={() => setShowReference(false)} aria-label={t("close")}>
              <X size={20} />
            </button>
            <div className="panel-card__heading">
              <h2 id="reference-modal-title" className="eyebrow">{t("reference")}</h2>
              <span className="reference-count">05</span>
            </div>
            <p className="reference-subtitle">{t("referenceSubtitle")}</p>
            <div className="reference-list">
              {(game?.reformation || lobby?.reformation || soloReformation ? REFORMATION_ROLE_IDS : ROLE_IDS).map((role) => (
                <article key={role} className="reference-row">
                  <span className="reference-emblem" style={{ "--role-color": roleColor(role) } as CSSProperties}>
                    <RoleInsignia role={role} />
                  </span>
                  <span>
                    <strong>{ROLES[role].name}</strong>
                    <small>{lang === "th" ? ROLES[role].abilityTh : ROLES[role].ability}</small>
                  </span>
                </article>
              ))}
            </div>
        </ModalDialog>
      )}

      {showRules && (
        <Suspense fallback={null}>
          <RulesModal
            key={lang}
            lang={lang}
            showReformationRules={showReformationRules}
            closeLabel={t("closeDialog")}
            onClose={() => setShowRules(false)}
          />
        </Suspense>
      )}

    </>
  );
}
