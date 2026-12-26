import { Member } from "../profile/Member";
import { m } from "../../../paraglide/messages";
import { ArrowRight, Eye, Zap } from "lucide-react";
import { ToastMessage } from "../../components/ToastMessage";
import { useAppView } from "../../app/appView";
import { useTabKeys } from "../../app/hooks/useTabKeys";
import type { SetupTab } from "../../app/model";
import { CreateModeFields } from "./CreateModeFields";
import { JoinModeFields } from "./JoinModeFields";
import { MainMenu } from "../menu/MainMenu";
import { SoloModeFields } from "./SoloModeFields";
import { FieldError } from "./FieldError";
import { useFieldError } from "./useFieldError";
import { useSetupPages } from "./useSetupPages";

export function SetupScreen() {
  const { screen, reduceMotion, muted } = useAppView();
  const { page, start, backToMenu } = useSetupPages(screen === "setup", reduceMotion, muted);
  if (screen !== "setup") return null;
  if (page !== "setup") {
    return (
      <MainMenu
        leaving={page === "leaving" || page === "leaving-3d"}
        useThreeFire={page === "leaving-3d"}
        onStart={start}
      />
    );
  }
  return <GameSetup onBack={backToMenu} />;
}

function GameSetup({ onBack }: { onBack: () => void }) {
  const { lang,setShowProfile,setupTab, setSetupTab, playerCount, setToast, setShowRules, t } = useAppView();
  const onTabKeyDown = useTabKeys();
  return (
    <main id="main-content" className="page-shell setup-form-shell" tabIndex={-1}>
      <div className="setup-navigation">
        <button type="button" className="text-button" onClick={onBack}>← {m["app.main_menu"]()}</button>
        <button type="button" className="text-button" onClick={() => setShowRules(true)}>{t("openRules")}</button>
      </div>
      <section className="setup-panel">
        <div className="panel-kicker">
          <h1>{m["app.lobby_title"]()}</h1>
          <span className="panel-line" />
          <span className="panel-index">{playerCount <= 6 ? 15 : playerCount <= 8 ? 20 : 25} · 05</span>
        </div>
        <Member lang={lang} compact onOpen={()=>setShowProfile(true)} />
        <div className="mode-switch" role="tablist" aria-label={t("gameMode")} onKeyDown={onTabKeyDown}>
          {(["solo", "create", "join"] as SetupTab[]).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              id={`setup-tab-${tab}`}
              tabIndex={setupTab === tab ? 0 : -1}
              aria-selected={setupTab === tab}
              onClick={() => { setSetupTab(tab); setToast(null); }}
            >
              {t(tab)}
            </button>
          ))}
        </div>

        <section className="setup-tabpanel" role="tabpanel" aria-labelledby={`setup-tab-${setupTab}`}>
          <SetupForm />
          <ToastMessage />
        </section>
      </section>
    </main>
  );
}

function SetupForm() {
  const { setupTab, createPublic, name, setName, t, handleSetupSubmit } = useAppView();
  const { error, errorId, fieldProps } = useFieldError("playerName");
  return (
    <form className="setup-form" onSubmit={handleSetupSubmit}>
      <label className="field-label" htmlFor="playerName">{t("name")}</label>
      <input
        id="playerName"
        name="nickname"
        maxLength={22}
        autoComplete="nickname"
        autoCorrect="off"
        spellCheck={false}
        placeholder={t("namePlaceholder")}
        value={name}
        onChange={(e) => setName(e.target.value)}
        required
        {...fieldProps}
      />
      <FieldError id={errorId} text={error} />

      <div className="mode-fields">
        <SoloModeFields />

        <CreateModeFields />

        <JoinModeFields />
      </div>

      <button className="button button--primary" type="submit">
        {setupTab === "join"
          ? t("joinRoom")
          : setupTab === "create"
            ? (createPublic ? m["app.create_public_room"]() : t("createRoom"))
            : t("start")}
        <ArrowRight size={17} />
      </button>
      <p className="setup-footnote">
        {setupTab === "solo" ? <Zap size={14} /> : <Eye size={14} />}
        {setupTab === "solo" ? t("setupNote") : setupTab === "create" ? t("references") : t("tutorialLine")}
      </p>
    </form>
  );
}
