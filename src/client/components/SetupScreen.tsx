import { coverArt } from "../cardArt";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { m } from "../../paraglide/messages";
import { ArrowRight, Crown, Eye, FastForward, Globe, Lock, RefreshCw, Smartphone, Zap } from "lucide-react";
import { REFORMATION_ROLE_IDS, ROLE_IDS } from "../../shared/engine";
import { playCue } from "../audio";
import { WhatsNew } from "./WhatsNew";
import { CrestGallery } from "./HouseCrest";
import { FactionCard, TreasuryReserveCard } from "./RoleCard";
import { RoleCarousel } from "./RoleCarousel";
import { GalleryGuide } from "./RulesModal";
import { ChoicePill } from "./ChoicePill";
import { isGyroSupported, needsGyroPermission } from "../gyro";
import { useAppView, type SetupTab } from "../appView";

function gyroToggleLabel(gyroGranted: boolean, gyroEnabled: boolean): string {
  if (!gyroGranted && needsGyroPermission()) {
    return m["app.gyro_enable"]();
  }
  return gyroEnabled ? m["app.gyro_on"]() : m["app.gyro_off"]();
}

function SetupGallery() {
  const { lang, soloReformation, reduceMotion, handleInspectRole } = useAppView();
  return (
    <section className="gallery-section" aria-label={m["app.character_cards"]()}>
      <RoleCarousel
        roles={soloReformation ? REFORMATION_ROLE_IDS : ROLE_IDS}
        lang={lang}
        reduceMotion={reduceMotion}
        onInspect={handleInspectRole}
      />
      {soloReformation && (
        <div className="menu-expansion">
          <FactionCard faction="loyalist" lang={lang} /> Loyalist
          <TreasuryReserveCard coins={null} lang={lang} reduceMotion={reduceMotion} />
          <FactionCard faction="reformist" lang={lang} /> Reformist
        </div>
      )}
    </section>
  );
}

/** Classic / Reformation pill on the menu. The selected look is the `.menu-modes::before` thumb; this keeps it pinned
 *  to the pressed button and lets it glide between the two instead of blinking from one to the other. */
function CardSetSwitch() {
  const { soloReformation, setSoloReformation } = useAppView();
  const barRef = useRef<HTMLDivElement>(null);
  const placedRef = useRef(false);

  // `snap` writes the position with the thumb's transition off, so first paint and resizes never glide in from x = 0.
  const place = useCallback((snap: boolean) => {
    const bar = barRef.current;
    const active = bar?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!bar || !active) return;
    if (snap) bar.setAttribute("data-snap", "");
    bar.style.setProperty("--thumb-x", `${active.offsetLeft}px`);
    bar.style.setProperty("--thumb-w", `${active.offsetWidth}px`);
    if (snap) {
      void bar.offsetWidth;
      bar.removeAttribute("data-snap");
    }
  }, []);

  // Window resizes and web-font swaps change the labels' widths, so re-pin without animating.
  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const observer = new ResizeObserver(() => place(true));
    observer.observe(bar);
    return () => observer.disconnect();
  }, [place]);

  // First layout snaps into place (there is nothing to glide from); every later press glides.
  useLayoutEffect(() => {
    const snap = !placedRef.current;
    placedRef.current = true;
    place(snap);
  }, [place, soloReformation]);

  return (
    <div ref={barRef} className="menu-modes" role="group" aria-label={m["app.card_set"]()}>
      <button type="button" aria-pressed={!soloReformation} onClick={() => setSoloReformation(false)}>Classic</button>
      <button type="button" aria-pressed={soloReformation} onClick={() => setSoloReformation(true)}>Reformation</button>
    </div>
  );
}

const INTRO_EMBERS = [
  { x: "8%", y: "94%", s: "3px", d: "9.4s", del: "-1.2s", dx: "24px", o: "0.78" },
  { x: "15%", y: "98%", s: "2px", d: "11.8s", del: "-4.6s", dx: "-18px", o: "0.62" },
  { x: "23%", y: "92%", s: "4px", d: "8.8s", del: "-2.9s", dx: "30px", o: "0.7" },
  { x: "31%", y: "96%", s: "2.5px", d: "12.6s", del: "-6.4s", dx: "-14px", o: "0.66" },
  { x: "39%", y: "99%", s: "3px", d: "10.2s", del: "-0.8s", dx: "22px", o: "0.74" },
  { x: "47%", y: "93%", s: "2px", d: "13.1s", del: "-5.1s", dx: "16px", o: "0.58" },
  { x: "55%", y: "97%", s: "3.5px", d: "9.1s", del: "-3.4s", dx: "-26px", o: "0.8" },
  { x: "63%", y: "91%", s: "2.5px", d: "11.3s", del: "-7.2s", dx: "18px", o: "0.64" },
  { x: "71%", y: "95%", s: "4px", d: "9.9s", del: "-1.9s", dx: "-22px", o: "0.72" },
  { x: "79%", y: "98%", s: "2px", d: "12.4s", del: "-4.2s", dx: "20px", o: "0.56" },
  { x: "86%", y: "93%", s: "3px", d: "8.6s", del: "-6.8s", dx: "-28px", o: "0.76" },
  { x: "93%", y: "96%", s: "2.5px", d: "10.8s", del: "-2.4s", dx: "-16px", o: "0.62" },
  { x: "19%", y: "88%", s: "2px", d: "13.8s", del: "-8.9s", dx: "12px", o: "0.5" },
  { x: "44%", y: "86%", s: "3px", d: "11.5s", del: "-9.5s", dx: "-20px", o: "0.6" },
  { x: "68%", y: "89%", s: "2px", d: "12.9s", del: "-10.1s", dx: "26px", o: "0.54" },
  { x: "82%", y: "85%", s: "3px", d: "10.4s", del: "-5.7s", dx: "-12px", o: "0.68" },
] as const;

const BURN_SPARKS = Array.from({ length: 28 }, (_, i) => {
  const spread = ((i * 37) % 100) - 50;
  return {
    x: `${12 + ((i * 29) % 76)}%`,
    dx: `${Math.round(spread * 2.8)}px`,
    dy: `${-(48 + ((i * 19) % 52))}svh`,
    s: `${3 + (i % 5) * 1.4}px`,
    d: `${420 + (i % 6) * 48}ms`,
    del: `${(i % 7) * 28}ms`,
    kind: i % 5 === 0 ? "ash" : i % 3 === 0 ? "ember" : "gold",
  };
});

function MainMenu({
  leaving,
  useThreeFire,
  onStart,
}: {
  leaving: boolean;
  useThreeFire: boolean;
  onStart: (origin?: { x: number; y: number }) => void;
}) {
  const { lang, t, soloReformation, showRules, setShowRules, reduceMotion } = useAppView();
  const coverRef = useRef<HTMLElement>(null);
  const coverArtRef = useRef<HTMLImageElement>(null);
  const embersRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = coverRef.current;
    const art = coverArtRef.current;
    const embers = embersRef.current;
    if (!el || reduceMotion) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce), (hover: none)").matches) return;
    let raf = 0;
    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;
    const portraitQuery = window.matchMedia("(max-aspect-ratio: 6/5)");

    const tick = () => {
      currentX += (targetX - currentX) * 0.08;
      currentY += (targetY - currentY) * 0.08;
      if (portraitQuery.matches) {
        if (art) art.style.translate = "";
        if (embers) embers.style.translate = "";
      } else {
        if (art) art.style.translate = `${(-currentX * 9).toFixed(2)}px ${(-currentY * 7).toFixed(2)}px`;
        if (embers) embers.style.translate = `${(-currentX * 16).toFixed(2)}px ${(-currentY * 10).toFixed(2)}px`;
      }
      if (Math.abs(targetX - currentX) > 0.001 || Math.abs(targetY - currentY) > 0.001) {
        raf = requestAnimationFrame(tick);
      } else {
        raf = 0;
      }
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      targetX = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width - 0.5) * 2));
      targetY = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height - 0.5) * 2));
      if (!raf) raf = requestAnimationFrame(tick);
    };

    const onLeave = () => {
      targetX = 0;
      targetY = 0;
      if (!raf) raf = requestAnimationFrame(tick);
    };

    el.addEventListener("pointermove", onMove, { passive: true });
    el.addEventListener("pointerleave", onLeave);
    return () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      if (raf) cancelAnimationFrame(raf);
      if (art) art.style.translate = "";
      if (embers) embers.style.translate = "";
    };
  }, [reduceMotion]);

  const startFromButton = (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onStart({
      x: (r.left + r.width / 2) / Math.max(window.innerWidth, 1),
      y: 1 - (r.top + r.height / 2) / Math.max(window.innerHeight, 1),
    });
  };

  return (
    <main id="main-content" tabIndex={-1} className={`page-shell menu-shell${leaving ? ` menu-leaving${useThreeFire ? " menu-leaving--3d" : ""}` : ""}`}>
      <section ref={coverRef} className="court-cover" aria-labelledby="cover-title">
        <img className="court-cover__backdrop" src={coverArt} alt="" aria-hidden="true" decoding="async" />
        <img ref={coverArtRef} className="court-cover__art" src={coverArt} alt="" width={1248} height={832} fetchPriority="high" />
        <div className="court-cover__aura" aria-hidden="true" />
        <div className="court-cover__mist" aria-hidden="true" />
        <div ref={embersRef} className="court-embers" aria-hidden="true">
          {INTRO_EMBERS.map((e, i) => (
            <span
              key={i}
              style={{
                "--ex": e.x,
                "--ey": e.y,
                "--es": e.s,
                "--ed": e.d,
                "--edel": e.del,
                "--edx": e.dx,
                "--eo": e.o,
              } as React.CSSProperties}
            />
          ))}
        </div>
        <div className="court-cover__copy">
          <div className="court-seal" aria-hidden="true"><Crown size={28} /></div>
          <h1 id="cover-title">{m["app.cover_title"]()}</h1>
          <p>{t("subtitle")}</p>
          <button
            type="button"
            data-no-tap
            className="button button--primary menu-start"
            onClick={startFromButton}
          >
            {m["app.start_game"]()} <ArrowRight size={18} />
          </button>
          <div className="menu-actions">
            {!showRules && <GalleryGuide key={lang + soloReformation} lang={lang} expanded={soloReformation} />}
            <button type="button" className="text-button" onClick={() => setShowRules(true)}>{t("openRules")}</button>
            <WhatsNew />
            <a className="menu-scroll-link" href="#court-cards">{m["app.view_cards"]()} <span aria-hidden="true">↓</span></a>
          </div>
        </div>
      </section>
      <section id="court-cards" className="menu-collection" tabIndex={-1} aria-labelledby="collection-title">
        <h2 id="collection-title">{m["app.collection_title"]()}</h2>
        <CardSetSwitch />
        <SetupGallery />
        <GyroToggle />
        <button
          type="button"
          data-no-tap
          className="button button--primary menu-start"
          onClick={startFromButton}
        >
          {m["app.set_up_game"]()} <ArrowRight size={18} />
        </button>
      </section>
      <CrestGallery />
      {leaving && !useThreeFire && (
        <div className="court-burn-fx" aria-hidden="true">
          <div className="court-burn-ring" />
          <div className="court-burn-wash" />
          <div className="court-burn-sparks">
            {BURN_SPARKS.map((sp, i) => (
              <span
                key={i}
                className={`burn-spark burn-spark--${sp.kind}`}
                style={{
                  "--bx": sp.x,
                  "--bdx": sp.dx,
                  "--bdy": sp.dy,
                  "--bs": sp.s,
                  "--bd": sp.d,
                  "--bdel": sp.del,
                } as React.CSSProperties}
              />
            ))}
          </div>
        </div>
      )}
    </main>
  );
}

export function SetupScreen() {
  const { screen, reduceMotion, muted } = useAppView();
  const [page, setPage] = useState<"menu" | "leaving" | "leaving-3d" | "setup">(() =>
    new URL(location.href).searchParams.has("room") ? "setup" : "menu",
  );
  const focusNext = useRef(false);
  const fireFnRef = useRef<typeof import("../fireTransition3d").runFireTransition | null>(null);
  const cancelFireRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (screen !== "setup" || page !== "menu" || reduceMotion) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let cancelled = false;
    let idleTimer: number | null = null;
    void import("../fireTransition3d")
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

function GyroToggle() {
  const { reduceMotion, gyroEnabled, gyroGranted, handleGyroToggle } = useAppView();
  if (reduceMotion || !isGyroSupported()) return null;
  return (
    <button
      type="button"
      className={`gyro-pill${gyroEnabled && gyroGranted ? " is-active" : ""}`}
      aria-pressed={gyroEnabled && gyroGranted}
      onClick={() => void handleGyroToggle()}
    >
      <Smartphone size={13} />
      {gyroToggleLabel(gyroGranted, gyroEnabled)}
    </button>
  );
}

function SoloModeFields() {
  const { setupTab } = useAppView();
  return (
    <div className="mode-fields__set" aria-hidden={setupTab !== "solo"} inert={setupTab !== "solo"}>
      <SoloPlayerSettings />
      <SoloExpansionSettings />
      <SoloBotSettings />
    </div>
  );
}

function SoloPlayerSettings() {
  const { playerCount, setPlayerCount, firstSeat, setFirstSeat, name, t } = useAppView();
  return (
    <div className="solo-pickers">
      <div className="field-group">
        <span className="field-label">{t("players")}</span>
        <div className="choice-pills" role="group">
          {Array.from({ length: 9 }, (_, i) => i + 2).map((n) => (
            <ChoicePill
              key={n}
              selected={playerCount === n}
              onClick={() => { setPlayerCount(n); setFirstSeat((s) => (s < 0 ? -1 : Math.min(s, n - 1))); }}
            >
              {n}
            </ChoicePill>
          ))}
        </div>
      </div>
      <div className="field-group">
        <span className="field-label">{t("firstTurn")}</span>
        <div className="choice-pills" role="group">
          <ChoicePill selected={firstSeat === -1} onClick={() => { setFirstSeat(-1); }}>
            {m["app.random"]()}
          </ChoicePill>
          {Array.from({ length: playerCount }, (_, idx) => (
            <ChoicePill key={idx} selected={firstSeat === idx} onClick={() => { setFirstSeat(idx); }}>
              {idx === 0 ? (name || m["app.seat_you"]()) : m["app.seat_bot"]({ index: idx })}
            </ChoicePill>
          ))}
        </div>
      </div>
    </div>
  );
}

function SoloExpansionSettings() {
  const { playerCount, soloReformation, setSoloReformation } = useAppView();
  return (
    <div className="field-group expansion-picker">
      <span className="field-label">{m["app.expansion_mode"]()}</span>
      <div className="choice-pills" role="group" aria-label={m["app.choose_game_mode"]()}>
        {[false, true].map((enabled) => (
          <ChoicePill
            key={String(enabled)}
            selected={soloReformation === enabled}
            aria-pressed={soloReformation === enabled}
            onClick={() => setSoloReformation(enabled)}
          >
            {enabled ? "Reformation" : "Classic"}
          </ChoicePill>
        ))}
      </div>
      {playerCount > 6 && (
        <p className="field-hint">
          {playerCount <= 8
            ? m["app.deck_size_8_hint"]()
            : m["app.deck_size_10_hint"]()}
        </p>
      )}
      <p className="field-hint">
        {soloReformation
          ? m["app.reformation_mode_hint"]()
          : m["app.classic_mode_hint"]()}
      </p>
    </div>
  );
}

function SoloBotSettings() {
  const { soloBotDifficulty, setSoloBotDifficulty, soloFastBots, setSoloFastBots } = useAppView();
  return (
    <div className="form-row solo-ai-row">
      <div className="field-group">
        <span className="field-label">{m["app.bot_ai"]()}</span>
        <div className="choice-pills" role="group">
          <ChoicePill selected={soloBotDifficulty === "normal"} onClick={() => setSoloBotDifficulty("normal")}>
            {m["app.bot_standard"]()}
          </ChoicePill>
          <ChoicePill selected={soloBotDifficulty === "hard"} onClick={() => setSoloBotDifficulty("hard")}>
            {m["app.bot_hard_smart_ai"]()}
          </ChoicePill>
        </div>
      </div>
      <div className="field-group">
        <span className="field-label">{m["app.bot_speed"]()}</span>
        <div className="choice-pills" role="group">
          <ChoicePill selected={!soloFastBots} onClick={() => setSoloFastBots(false)}>
            {m["app.bot_speed_normal"]()}
          </ChoicePill>
          <ChoicePill selected={soloFastBots} onClick={() => setSoloFastBots(true)}>
            <FastForward size={13} /> {m["app.bot_speed_fast"]()}
          </ChoicePill>
        </div>
      </div>
    </div>
  );
}

function CreateModeFields() {
  const { setupTab, createPublic, setCreatePublic, createBotDifficulty, setCreateBotDifficulty, t } = useAppView();
  return (
    <div className="mode-fields__set" aria-hidden={setupTab !== "create"} inert={setupTab !== "create"}>
      <div className="mode-fields__set--note" style={{ marginBottom: 12 }}>
        <p><Eye size={18} /><span>{t("hostNote")}</span></p>
      </div>
      <div className="form-row solo-ai-row">
        <div className="field-group">
          <span className="field-label">{m["app.room_visibility"]()}</span>
          <div className="choice-pills" role="group">
            <ChoicePill selected={!createPublic} onClick={() => setCreatePublic(false)}>
              <Lock size={13} /> {m["app.private"]()}
            </ChoicePill>
            <ChoicePill selected={createPublic} onClick={() => setCreatePublic(true)}>
              <Globe size={13} /> {m["app.public"]()}
            </ChoicePill>
          </div>
        </div>
        <div className="field-group">
          <span className="field-label">{m["app.bot_ai"]()}</span>
          <div className="choice-pills" role="group">
            <ChoicePill selected={createBotDifficulty === "normal"} onClick={() => setCreateBotDifficulty("normal")}>
              {m["app.bot_standard"]()}
            </ChoicePill>
            <ChoicePill selected={createBotDifficulty === "hard"} onClick={() => setCreateBotDifficulty("hard")}>
              {m["app.bot_hard_smart"]()}
            </ChoicePill>
          </div>
        </div>
      </div>
    </div>
  );
}

function JoinModeFields() {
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
