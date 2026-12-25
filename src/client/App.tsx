import type { CSSProperties } from "react";
import { X } from "lucide-react";
import { REFORMATION_ROLE_IDS, ROLE_IDS, ROLES } from "../shared/engine";
import { CardInspectModal } from "./components/CardInspectModal";
import { ShufflePreview } from "./features/deal/ShufflePreview";
import { ModalDialog } from "./components/ModalDialog";
import { ProfileModal } from "./features/profile/ProfileModal";
import { RoleInsignia } from "./components/RoleCard";
import { RulesModal } from "./features/rules/RulesModal";
import { resetPlayerStats } from "./lib/stats";
import { roleColor } from "./lib/theme";
import { useAppView, AppViewContext, useAppViewModel } from "./app/appView";
import { Topbar } from "./components/Topbar";
import { SetupScreen } from "./features/setup/SetupScreen";
import { LobbyScreen } from "./features/lobby/LobbyScreen";
import { GameScreen } from "./features/game/GameScreen";
import { ChatDrawer } from "./features/chat/ChatDrawer";

export function App() {
  const appView = useAppViewModel();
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
      <GameScreen />
      <AppDialogs />
      <JoinApprovals />
      <ChatDrawer />
    </>
  );
}

function JoinApprovals() {
  const { joinPending, joinRequests, cancelJoin, sendRoom, t } = useAppView();
  const waitTitle = t(joinPending?.forGame ? "joinWaitingGame" : "joinWaiting");
  const waitHint = t(joinPending?.forGame ? "joinWaitingGameHint" : "joinWaitingHint");
  return (
    <>
      {joinPending?.by === "code" && (
        <ModalDialog className="card-dialog-modal join-wait-modal is-entering" labelledBy="join-wait-title">
          <p id="join-wait-title" role="status" className="join-wait-modal__title"><i className="live-dot" />{waitTitle}</p>
          <p>{waitHint}</p>
          <button type="button" className="button button--quiet" onClick={cancelJoin}>{t("cancel")}</button>
        </ModalDialog>
      )}

      {joinRequests.length > 0 && (
        <div className="join-requests" aria-live="assertive">
          {joinRequests.map((request) => (
            <section key={request.requestId} className="join-request-card">
              <p><strong>{request.name}</strong> {t("joinAsks")}</p>
              <div className="join-request-card__actions">
                <button type="button" className="button button--primary" onClick={() => sendRoom("join-respond", { requestId: request.requestId, approve: true })}>
                  {t("approve")}
                </button>
                <button type="button" className="button button--secondary" onClick={() => sendRoom("join-respond", { requestId: request.requestId, approve: false })}>
                  {t("deny")}
                </button>
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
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
        <ProfileModal
          stats={playerStats}
          playerName={name.trim()}
          lang={lang}
          onReset={() => setPlayerStats(resetPlayerStats())}
          onClose={() => setShowProfile(false)}
        />
      )}

      {showReference && (
        <ModalDialog className="card-dialog-modal reference-modal is-entering" labelledBy="reference-modal-title" onDismiss={() => setShowReference(false)}>
            <button type="button" className="card-viewer__close" onClick={() => setShowReference(false)} aria-label={t("close")}>
              <X size={20} />
            </button>
            <div className="panel-card__heading">
              <span id="reference-modal-title" className="eyebrow">{t("reference")}</span>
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
        <RulesModal
          key={lang}
          lang={lang}
          showReformationRules={showReformationRules}
          closeLabel={t("closeDialog")}
          onClose={() => setShowRules(false)}
        />
      )}

    </>
  );
}
