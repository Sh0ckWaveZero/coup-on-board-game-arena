import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { m } from "../../../paraglide/messages";
import { ArrowRight, Eye, Zap } from "lucide-react";
import { playCue } from "../../audio/audio";
import { useAppView } from "../../app/appView";
import type { SetupTab } from "../../app/model";
import { CreateModeFields } from "./CreateModeFields";
import { JoinModeFields } from "./JoinModeFields";
import { MainMenu } from "../menu/MainMenu";
import { SoloModeFields } from "./SoloModeFields";

export function SetupScreen() {
  const { screen, reduceMotion, muted } = useAppView();
  const [page, setPage] = useState<"menu" | "leaving" | "leaving-3d" | "setup">(() =>
    new URL(location.href).searchParams.has("room") ? "setup" : "menu",
  );
  const focusNext = useRef(false);
  const fireFnRef = useRef<typeof import("../../three/fireTransition3d").runFireTransition | null>(null);
  const cancelFireRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (screen !== "setup" || page !== "menu" || reduceMotion) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let cancelled = false;
    let idleTimer: number | null = null;
    void import("../../three/fireTransition3d")
      .then((mod) => {
        if (cancelled) return;
        fireFnRef.current = mod.runFireTransition;
        // Pre-bake seamless FBM noise texture & compile shaders during idle so click has ZERO hitch.
        idleTimer = window.setTimeout(() => {
          if (!cancelled) mod.warmFireTransition();
        }, 120);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (idleTimer !== null) window.clearTimeout(idleTimer);
    };
  }, [screen, page, reduceMotion]);

  useEffect(() => () => {
    cancelFireRef.current?.();
    cancelFireRef.current = null;
  }, []);

  useEffect(() => {
    if (page !== "leaving") return;
    const timer = window.setTimeout(() => setPage("setup"), 680);
    return () => window.clearTimeout(timer);
  }, [page]);
  useLayoutEffect(() => {
    if (!focusNext.current || page === "leaving" || page === "leaving-3d") return;
    focusNext.current = false;
    document.getElementById("main-content")?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [page]);
  if (screen !== "setup") return null;
  const start = (origin?: { x: number; y: number }) => {
    focusNext.current = true;
    if (reduceMotion || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPage("setup");
      return;
    }
    playCue("fireTransition", muted);
    const runFire = fireFnRef.current;
    if (runFire) {
      setPage("leaving-3d");
      cancelFireRef.current = runFire({
        originX: origin?.x,
        originY: origin?.y,
        onMidpoint: () => setPage("setup"),
        onDone: () => {
          cancelFireRef.current = null;
        },
      });
      return;
    }
    setPage("leaving");
  };
  if (page !== "setup") {
    return (
      <MainMenu
        leaving={page === "leaving" || page === "leaving-3d"}
        useThreeFire={page === "leaving-3d"}
        onStart={start}
      />
    );
  }
  return <GameSetup onBack={() => { focusNext.current = true; setPage("menu"); }} />;
}

function GameSetup({ onBack }: { onBack: () => void }) {
  const { setupTab, setSetupTab, playerCount, toast, setToast, setShowRules, t } = useAppView();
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
        <div className="mode-switch" role="tablist" aria-label={t("gameMode")}>
          {(["solo", "create", "join"] as SetupTab[]).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={setupTab === tab}
              onClick={() => { setSetupTab(tab); setToast(null); }}
            >
              {t(tab)}
            </button>
          ))}
        </div>

        <section className="setup-tabpanel" role="tabpanel">
          <SetupForm />
          {toast && <p role={toast.isError ? "alert" : "status"} className={toast.isError ? "inline-error" : "inline-notice"}>{toast.text}</p>}
        </section>
      </section>
    </main>
  );
}

function SetupForm() {
  const { setupTab, createPublic, name, setName, t, handleSetupSubmit } = useAppView();
  return (
    <form className="setup-form" onSubmit={handleSetupSubmit}>
      <label className="field-label" htmlFor="playerName">{t("name")}</label>
      <input
        id="playerName"
        maxLength={22}
        autoComplete="nickname"
        placeholder={t("namePlaceholder")}
        value={name}
        onChange={(e) => setName(e.target.value)}
        required
      />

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
