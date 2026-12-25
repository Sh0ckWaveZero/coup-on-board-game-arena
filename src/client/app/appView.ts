import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { getLocale, setLocale } from "../../paraglide/runtime";
import { m } from "../../paraglide/messages";
import {
  TEXT,
  answerChallenge,
  chooseInfluence,
  chooseExamineCard,
  chooseStartingFaction,
  completeExamine,
  completeExchange,
  createGame,
  shuffleSeats,
  localizeError,
  respondBlock,
  respondChallenge,
  respondEmbezzle,
  submitAction,
  viewGameForPlayer,
  type ActionId,
  type BotDifficulty,
  type GameState,
  type GameView,
  type Lang,
  type RoleId,
} from "../../shared/engine";
import {
  botChooseAction,
  botChooseBlock,
  botChooseEmbezzleResponse,
  botChooseExamine,
  botChooseExamineCard,
  botChooseExchange,
  botChooseLoss,
  botChooseProof,
  botChooseStartingFaction,
  botShouldChallenge,
} from "../../shared/bot";
import {
  blockHeldOnTransition,
  challengeOutcomeTargetOnTransition,
  factionShiftsOnTransition,
  scoreMood,
} from "../audio/cues";
import { playCue, setScoreMood, setBgmTheme, setBgmVolume, setSfxVolume, type BgmTheme, type CueKind } from "../audio/audio";
import type { ThreeFxEngine, ScreenPoint } from "../three/fx3d";
import type { LiveKitMedia, MediaSnapshot } from "../features/media/live-media";
import {
  drawShuffle,
  parseShuffleBag,
  parseShuffleChoice,
  type ShuffleBag,
  type ShuffleChoice,
} from "../../shared/shuffle";
import type { MediaPlayerInfo } from "../features/media/MediaStrip";
import { classifyLog, renderLogTokens } from "../lib/logFormat";
import {
  createEmptyRoleClaims,
  loadPlayerStats,
  recordFinishedMatch,
  type MatchDelta,
  type PlayerStats,
} from "../lib/stats";
import { computeReconnectDelayMs } from "../lib/reconnect";
import {
  applyHoloAtPoint,
  clearHoloTilt,
  getStoredGyroEnabled,
  isGyroGranted,
  isGyroSecure,
  isGyroSupported,
  needsGyroPermission,
  probeGyroAutoGrant,
  requestGyroPermission,
  setStoredGyroEnabled,
  subscribeGyroTilt,
} from "../lib/gyro";

type AppViewModel = ReturnType<typeof useAppViewModel>;
export const AppViewContext = createContext<AppViewModel | null>(null);

export function useAppView() {
  const view = useContext(AppViewContext);
  if (!view) throw new Error("App view must be rendered inside AppViewContext");
  return view;
}

const BOT_NAMES = ["Morrow", "Vela", "Rook", "Sable", "Orrin", "Nyx", "Corvin", "Iris", "Vale"];
export const LOCAL_ID = "you";

type ScreenMode = "setup" | "lobby" | "game";
export type SetupTab = "solo" | "create" | "join";

interface LobbyData {
  roomId: string;
  hostId: string;
  isPublic?: boolean;
  botDifficulty?: BotDifficulty;
  livekitEnabled: boolean;
  turnTimeoutSec?: number;
  reformation?: boolean;
  roundNumber?: number;
  scores?: Record<string, number>;
  history?: MatchRecord[];
  chat?: ChatEntry[];
  spectators?: { id: string; name: string }[];
  players: (MediaPlayerInfo & { isHost: boolean; isBot?: boolean; wins?: number })[];
}

interface PublicRoomSummary {
  roomId: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  spectatorCount: number;
  reformation: boolean;
  botDifficulty: BotDifficulty;
  status: "lobby" | "playing" | "finished";
  turnNumber: number;
}

interface ChatEntry {
  id: string;
  playerId: string;
  playerName: string;
  text: string;
  ts: number;
  isSpectator?: boolean;
}

interface MatchRecord {
  round: number;
  mode: "classic" | "reformation";
  winnerName: string;
  turns: number;
  players: number;
  ts: number;
}

export function appBasePath(): string {
  const path = location.pathname || "/";
  return path.endsWith("/") ? path : path.replace(/\/[^/]*$/, "/");
}

function centerOf(el: Element | null): ScreenPoint | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (!r.width && !r.height) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function storedVolume(key: string, fallback: number): number {
  const stored = localStorage.getItem(key);
  if (stored === null) return fallback;
  const value = Number(stored);
  return Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : fallback;
}

/** This device's shuffle setting. "off" skips the animation here and is never sent to a room. */
type ShuffleSetting = ShuffleChoice | "off";

function storedShuffleSetting(): ShuffleSetting {
  const saved = localStorage.getItem("court-shuffle");
  return saved === "off" ? saved : parseShuffleChoice(saved);
}

function storedShuffleBag(): ShuffleBag {
  try {
    return parseShuffleBag(JSON.parse(localStorage.getItem("court-shuffle-bag") ?? "null"));
  } catch {
    return parseShuffleBag(null);
  }
}

type MotionChoice = "reduce" | "full";
const MOTION_KEY = "court-reduce-motion";

/** Older versions saved "true" or "false" on every visit, so only "true" shows that the player chose. */
function storedMotionChoice(): MotionChoice | null {
  const stored = localStorage.getItem(MOTION_KEY);
  if (stored === "reduce" || stored === "true") return "reduce";
  return stored === "full" ? "full" : null;
}

export function useSystemReduceMotion() {
  const [reduced, setReduced] = useState(() =>
    typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches),
  );

  useEffect(() => {
    const mediaQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mediaQuery) return;
    const syncPreference = () => setReduced(mediaQuery.matches);
    syncPreference();
    if (mediaQuery.addEventListener) mediaQuery.addEventListener("change", syncPreference);
    else mediaQuery.addListener(syncPreference);
    return () => {
      if (mediaQuery.removeEventListener) mediaQuery.removeEventListener("change", syncPreference);
      else mediaQuery.removeListener(syncPreference);
    };
  }, []);

  return reduced;
}

export function useAppViewModel() {
  const [lang, setLangState] = useState<Lang>(() => getLocale());
  const setLang = useCallback((update: (l: Lang) => Lang) => {
    const next = update(getLocale());
    setLocale(next, { reload: false });
    setLangState(next);
  }, []);
  const [muted, setMuted] = useState<boolean>(() => localStorage.getItem("court-muted") !== "false");
  const systemReduceMotion = useSystemReduceMotion();
  const [motionChoice, setMotionChoice] = useState<MotionChoice | null>(storedMotionChoice);
  const reduceMotion = motionChoice ? motionChoice === "reduce" : systemReduceMotion;
  // Choosing what the device already asks for is not an override, so later changes on the device still apply.
  const setReduceMotion = useCallback((next: boolean) => {
    setMotionChoice(next === systemReduceMotion ? null : next ? "reduce" : "full");
  }, [systemReduceMotion]);
  const [sfxVolume, setSfxVolumeState] = useState(() => storedVolume("court-sfx-volume", 85));
  const [bgmVolume, setBgmVolumeState] = useState(() => storedVolume("court-bgm-volume", 45));
  const [bgmEnabled, setBgmOn] = useState(false);
  const [bgmTheme, setBgmThemeState] = useState<BgmTheme>(() =>
    localStorage.getItem("court-bgm-theme") === "space" ? "space" : "court",
  );

  const [shuffleSetting, setShuffleSetting] = useState(storedShuffleSetting);
  const [showShufflePreview, setShowShufflePreview] = useState(false);
  const shuffleChoice: ShuffleChoice = shuffleSetting === "off" ? "random" : shuffleSetting;

  const [screen, setScreen] = useState<ScreenMode>("setup");
  const [setupTab, setSetupTab] = useState<SetupTab>(() => (new URL(location.href).searchParams.has("room") ? "join" : "solo"));
  const [playerCount, setPlayerCount] = useState(4);
  const [soloReformation, setSoloReformation] = useState(false);
  const [soloBotDifficulty, setSoloBotDifficulty] = useState<BotDifficulty>("normal");
  const [soloFastBots, setSoloFastBots] = useState<boolean>(() => localStorage.getItem("court-solo-fast") === "true");
  const [autoPassChallenge, setAutoPassChallenge] = useState<boolean>(() => localStorage.getItem("court-auto-pass") === "true");
  const [gyroEnabled, setGyroEnabled] = useState<boolean>(() => getStoredGyroEnabled());
  const [gyroGranted, setGyroGranted] = useState<boolean>(() => isGyroGranted());
  const [createPublic, setCreatePublic] = useState(false);
  const [createBotDifficulty, setCreateBotDifficulty] = useState<BotDifficulty>("normal");
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [loadingPublicRooms, setLoadingPublicRooms] = useState(false);
  const [firstSeat, setFirstSeat] = useState(-1);
  const [name, setName] = useState("");
  const [roomCodeInput, setRoomCodeInput] = useState(() => (new URL(location.href).searchParams.get("room") || "").toUpperCase());

  const [roomId, setRoomId] = useState<string | null>(null);
  const [myId, setMyId] = useState<string>(LOCAL_ID);
  const [isHost, setIsHost] = useState(false);
  const [isSpectator, setIsSpectator] = useState(false);
  const [spectatorCount, setSpectatorCount] = useState(0);
  const [roomHostId, setRoomHostId] = useState("");
  const [livekitEnabled, setLivekitEnabled] = useState(false);
  const [lobby, setLobby] = useState<LobbyData | null>(null);
  const [rosterPlayers, setRosterPlayers] = useState<{ id: string; name: string }[]>([]);
  const [lobbyFirstId, setLobbyFirstId] = useState<string>("random");
  /** Set while this client waits for the room to let it in; "code" joiners hold an unattached socket. forGame: the round is still being played. */
  const [joinPending, setJoinPending] = useState<{ by: "code" | "spectator"; forGame: boolean } | null>(null);
  const [joinRequests, setJoinRequests] = useState<{ requestId: string; name: string }[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatEntry[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [unreadChat, setUnreadChat] = useState(0);
  const [matchHistory, setMatchHistory] = useState<MatchRecord[]>([]);

  const [playerStats, setPlayerStats] = useState<PlayerStats>(() => loadPlayerStats());
  const [showProfile, setShowProfile] = useState(false);

  const [game, setGame] = useState<GameView | null>(null);
  const [turnDeadline, setTurnDeadline] = useState<number | null>(null);
  const [afkIds, setAfkIds] = useState<string[]>([]);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [roundNumber, setRoundNumber] = useState(1);
  const [seatReactions, setSeatReactions] = useState<Record<string, { id: number; emoji: string }>>({});
  const [selectedAction, setSelectedAction] = useState<ActionId>("income");
  const [selectedTarget, setSelectedTarget] = useState("");
  const [turnModalHidden, setTurnModalHidden] = useState(false);
  const [dealActive, setDealActive] = useState(false);
  const [unopenedSlots, setUnopenedSlots] = useState<number[]>([]);
  const [replacementDraw, setReplacementDraw] = useState<{ id: number; slotIndex: number; role: RoleId } | null>(null);
  const [replacementQueue, setReplacementQueue] = useState<{ slotIndex: number; role: RoleId }[]>([]);

  const [toast, setToast] = useState<{ text: string; isError: boolean } | null>(null);
  const [inspectRole, setInspectRole] = useState<RoleId | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [showReference, setShowReference] = useState(false);
  const [assassinationImpactId, setAssassinationImpactId] = useState(0);

  const [media, setMedia] = useState<MediaSnapshot>({
    connected: false,
    connecting: false,
    audioOn: false,
    videoOn: false,
    busyAudio: false,
    busyVideo: false,
    streams: new Map(),
    speaking: new Set(),
  });

  const engineRef = useRef<GameState | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const pingTimerRef = useRef<number>(0);
  const disposeSocketRef = useRef<(() => void) | null>(null);
  const suppressReconnectRef = useRef(false);
  const reconnectTimerRef = useRef<number>(0);
  const reconnectAttemptRef = useRef(0);
  const botTimerRef = useRef<number>(0);
  const toastTimerRef = useRef<number>(0);
  const fxRef = useRef<ThreeFxEngine | null>(null);
  const liveMediaRef = useRef<LiveKitMedia | null>(null);
  const liveMediaPromiseRef = useRef<Promise<LiveKitMedia> | null>(null);
  const prevGameRef = useRef<GameView | null>(null);
  const latestGameRef = useRef<GameView | null>(null);
  const audioMenuRef = useRef<HTMLDetailsElement | null>(null);
  const gameMenuRef = useRef<HTMLDetailsElement | null>(null);
  const chatDrawerRef = useRef<HTMLElement | null>(null);
  const chatLogRef = useRef<HTMLDivElement | null>(null);
  const chatRoomRef = useRef("");
  const seenChatIdsRef = useRef<Set<string>>(new Set());
  const chatOpenRef = useRef(chatOpen);
  const lastPromptKeyRef = useRef<string>("");
  const langRef = useRef(lang);
  const mutedRef = useRef(muted);
  const reduceMotionRef = useRef(reduceMotion);
  const dealActiveRef = useRef(dealActive);
  const myIdRef = useRef(myId);
  const isSpectatorRef = useRef(isSpectator);
  const soloMatchIdRef = useRef("");
  const recordedMatchKeyRef = useRef("");
  const playerStatsRef = useRef(playerStats);
  const matchDeltaRef = useRef<MatchDelta>({
    challengesMade: 0,
    challengesWon: 0,
    bluffsAttempted: 0,
    bluffsSurvived: 0,
    blocksMade: 0,
    coupsLaunched: 0,
    roleClaims: createEmptyRoleClaims(),
  });
  const activeBluffRef = useRef(false);
  const activeChallengeRef = useRef(false);
  const replacementDrawSequenceRef = useRef(0);
  // Mirror state into refs after every commit so callbacks, timers and socket
  // listeners always read the latest committed value (layout effects run before
  // passive effects and before control returns to the event loop).
  useLayoutEffect(() => {
    langRef.current = lang;
    mutedRef.current = muted;
    reduceMotionRef.current = reduceMotion;
    dealActiveRef.current = dealActive;
    myIdRef.current = myId;
    isSpectatorRef.current = isSpectator;
    latestGameRef.current = game;
    chatOpenRef.current = chatOpen;
    playerStatsRef.current = playerStats;
  });

  const resetMatchTracking = useCallback(() => {
    activeBluffRef.current = false;
    activeChallengeRef.current = false;
    matchDeltaRef.current = {
      challengesMade: 0,
      challengesWon: 0,
      bluffsAttempted: 0,
      bluffsSurvived: 0,
      blocksMade: 0,
      coupsLaunched: 0,
      roleClaims: createEmptyRoleClaims(),
    };
  }, []);

  const t = useCallback((key: string) => TEXT[lang][key] ?? TEXT.en[key] ?? key, [lang]);

  const showToast = useCallback((text: string, isError = true) => {
    window.clearTimeout(toastTimerRef.current);
    setToast({ text, isError });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const handleInspectRole = useCallback((role: RoleId) => {
    if (!reduceMotionRef.current && gyroEnabled && !isGyroGranted() && needsGyroPermission() && isGyroSecure()) {
      void requestGyroPermission().then((ok) => {
        if (ok) {
          setGyroGranted(true);
          setGyroEnabled(true);
        }
      });
    }
    setInspectRole(role);
  }, [gyroEnabled]);

  const handleGyroToggle = useCallback(async () => {
    if (!isGyroSecure()) {
      showToast(m["app.gyro_requires_https"]());
      return;
    }
    if (!gyroGranted && needsGyroPermission()) {
      const ok = await requestGyroPermission();
      setGyroGranted(ok);
      setGyroEnabled(ok);
      if (!ok) {
        showToast(m["app.gyro_permission_denied"]());
      }
    } else {
      setGyroEnabled((value) => !value);
    }
  }, [lang, gyroGranted, showToast]);

  // Lazy-load Three.js WebGL FX Overlay once a game screen is entered
  useEffect(() => {
    if (screen !== "game" || fxRef.current) return;
    let cancelled = false;
    void import("../three/fx3d")
      .then(({ ThreeFxEngine }) => {
        if (cancelled || fxRef.current) return;
        const fx = new ThreeFxEngine(document.body, reduceMotionRef.current, dealActiveRef.current);
        fxRef.current = fx;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [screen]);

  useEffect(() => {
    fxRef.current?.setPaused(dealActive);
  }, [dealActive]);

  useEffect(() => {
    return () => {
      fxRef.current?.dispose();
      fxRef.current = null;
    };
  }, []);

  useEffect(() => {
    fxRef.current?.setReducedMotion(reduceMotion);
    document.body.classList.toggle("reduce-motion", reduceMotion);
  }, [reduceMotion]);

  useEffect(() => {
    if (motionChoice) localStorage.setItem(MOTION_KEY, motionChoice);
    else localStorage.removeItem(MOTION_KEY);
  }, [motionChoice]);

  useEffect(() => {
    document.documentElement.lang = lang;
    const skipLink = document.querySelector(".skip-link");
    if (skipLink) skipLink.textContent = m["app.skip_to_content"]();
  }, [lang]);

  useEffect(() => {
    document.body.classList.toggle("sound-muted", muted);
    localStorage.setItem("court-muted", String(muted));
  }, [muted]);

  useEffect(() => {
    localStorage.setItem("court-sfx-volume", String(sfxVolume));
    setSfxVolume(muted ? 0 : sfxVolume / 100);
  }, [sfxVolume, muted]);

  useEffect(() => {
    localStorage.setItem("court-bgm-volume", String(bgmVolume));
    setBgmVolume(bgmVolume / 100);
  }, [bgmVolume]);

  const mood = screen === "game" && game && !dealActive ? scoreMood(game, myId) : "calm";
  useEffect(() => {
    setScoreMood(mood);
  }, [mood]);

  useEffect(() => {
    localStorage.setItem("court-bgm-theme", bgmTheme);
    setBgmTheme(bgmTheme);
  }, [bgmTheme]);

  useEffect(() => {
    localStorage.setItem("court-solo-fast", String(soloFastBots));
  }, [soloFastBots]);

  useEffect(() => {
    localStorage.setItem("court-auto-pass", String(autoPassChallenge));
  }, [autoPassChallenge]);

  useEffect(() => {
    setStoredGyroEnabled(gyroEnabled);
  }, [gyroEnabled]);

  useEffect(() => {
    if (!isGyroSupported() || isGyroGranted()) return;
    void probeGyroAutoGrant().then((ok) => {
      if (ok) setGyroGranted(true);
    });
  }, []);

  useEffect(() => {
    if (reduceMotion || !gyroEnabled || !gyroGranted || inspectRole) return;
    const selector = screen === "setup"
      ? ".role-gallery .holo-card"
      : screen === "game" && !dealActive
        ? ".hand-cards .holo-card"
        : "";
    if (!selector) return;

    const resetCards = () => {
      document.querySelectorAll<HTMLElement>(selector).forEach((el) => clearHoloTilt(el));
    };
    const stop = subscribeGyroTilt(
      (x, y) => {
        document.querySelectorAll<HTMLElement>(selector).forEach((el) => applyHoloAtPoint(el, x, y, true));
      },
      resetCards,
    );
    return () => {
      stop();
      resetCards();
    };
  }, [reduceMotion, gyroEnabled, gyroGranted, screen, dealActive, inspectRole, soloReformation]);

  const fetchPublicRooms = useCallback(async () => {
    setLoadingPublicRooms(true);
    try {
      const res = await fetch(`${appBasePath()}api/rooms`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { rooms?: PublicRoomSummary[] };
      if (Array.isArray(data.rooms)) setPublicRooms(data.rooms);
    } catch {
      /* Network error optional */
    } finally {
      setLoadingPublicRooms(false);
    }
  }, []);

  useEffect(() => {
    if (screen === "setup" && setupTab === "join") {
      void fetchPublicRooms();
    }
  }, [screen, setupTab, fetchPublicRooms]);

  // Global tactile click sound for interactive UI controls
  useEffect(() => {
    const onDocumentClick = (event: MouseEvent) => {
      if (mutedRef.current) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const interactive = target.closest(
        'button, summary, [role="tab"], [role="button"], .seat-card.is-targetable',
      );
      if (!interactive || interactive.closest("[data-no-tap]")) return;
      if (interactive.matches(":disabled") || interactive.getAttribute("aria-disabled") === "true") return;
      const cue: CueKind = interactive.classList.contains("button--primary") ? "tapPrimary" : "tap";
      playCue(cue, false);
    };
    document.addEventListener("click", onDocumentClick);
    return () => document.removeEventListener("click", onDocumentClick);
  }, []);

  // Chat receive sound, unread badge, auto-scroll, and mobile body scroll lock
  useEffect(() => {
    if (!roomId) {
      chatRoomRef.current = "";
      seenChatIdsRef.current.clear();
      setChatOpen(false);
      setUnreadChat(0);
      return;
    }
    if (chatRoomRef.current !== roomId) {
      chatRoomRef.current = roomId;
      seenChatIdsRef.current = new Set(chatMessages.map((entry) => entry.id));
      setUnreadChat(0);
      return;
    }
    const incoming = chatMessages.filter((entry) => !seenChatIdsRef.current.has(entry.id));
    for (const entry of incoming) seenChatIdsRef.current.add(entry.id);
    const othersIncoming = incoming.filter((entry) => entry.playerId !== myId);
    if (othersIncoming.length > 0) {
      playCue("chatReceive", mutedRef.current);
      if (!chatOpenRef.current) {
        setUnreadChat((count) => count + othersIncoming.length);
      }
    }
  }, [roomId, chatMessages, myId]);

  useEffect(() => {
    if (chatOpen) setUnreadChat(0);
    document.documentElement.classList.toggle("chat-lock", chatOpen);
    const drawer = chatDrawerRef.current;
    const syncViewport = () => {
      if (!drawer) return;
      const vv = window.visualViewport;
      if (!chatOpen || !vv || window.innerWidth > 680) {
        drawer.style.bottom = "";
        drawer.style.maxHeight = "";
        drawer.style.paddingBottom = "";
        return;
      }
      const layoutHeight = document.documentElement.clientHeight || window.innerHeight;
      const keyboardOffset = Math.max(0, layoutHeight - (vv.offsetTop + vv.height));
      drawer.style.bottom = `${Math.round(keyboardOffset)}px`;
      drawer.style.maxHeight = `${Math.max(210, Math.round(vv.height - 14))}px`;
      if (keyboardOffset > 40) drawer.style.paddingBottom = "10px";
      else drawer.style.paddingBottom = "";
      if (chatLogRef.current) chatLogRef.current.scrollTop = chatLogRef.current.scrollHeight;
    };
    syncViewport();
    const vv = window.visualViewport;
    if (chatOpen && vv) {
      vv.addEventListener("resize", syncViewport);
      vv.addEventListener("scroll", syncViewport);
      window.addEventListener("resize", syncViewport);
    }
    return () => {
      document.documentElement.classList.remove("chat-lock");
      if (vv) {
        vv.removeEventListener("resize", syncViewport);
        vv.removeEventListener("scroll", syncViewport);
      }
      window.removeEventListener("resize", syncViewport);
      if (drawer) {
        drawer.style.bottom = "";
        drawer.style.maxHeight = "";
        drawer.style.paddingBottom = "";
      }
    };
  }, [chatOpen]);

  useEffect(() => {
    const toEnd = () => {
      if (chatLogRef.current) chatLogRef.current.scrollTop = chatLogRef.current.scrollHeight;
    };
    toEnd();
    const frame = requestAnimationFrame(toEnd);
    return () => cancelAnimationFrame(frame);
  }, [chatMessages.length, chatOpen]);

  const ensureLiveMedia = useCallback(async () => {
    if (liveMediaRef.current) return liveMediaRef.current;
    if (!liveMediaPromiseRef.current) {
      liveMediaPromiseRef.current = import("../features/media/live-media")
        .then(({ LiveKitMedia }) => {
          const client = new LiveKitMedia(
            (snapshot) => setMedia(snapshot),
            (err) => showToast(localizeError(err, langRef.current)),
          );
          liveMediaRef.current = client;
          return client;
        })
        .catch((err) => {
          liveMediaPromiseRef.current = null;
          throw err;
        });
    }
    return liveMediaPromiseRef.current;
  }, [showToast]);

  // Preload LiveKit media client only in online rooms with LiveKit enabled
  useEffect(() => {
    if (roomId && livekitEnabled) {
      void ensureLiveMedia();
    }
  }, [roomId, livekitEnabled, ensureLiveMedia]);

  useEffect(() => {
    return () => {
      void liveMediaRef.current?.disconnect();
      liveMediaRef.current = null;
      liveMediaPromiseRef.current = null;
    };
  }, []);

  const chronicleItems = useMemo(() => {
    if (!game) return [];
    return game.log.slice(-12).reverse().map((line, i) => ({
      key: `${game.log.length - i}-${line}`,
      isLatest: i === 0,
      line,
      ...classifyLog(line),
      nodes: renderLogTokens(line, lang, game.players),
    }));
  }, [game, lang]);

  // Trigger Audio cues (always, even with reduceMotion) & Three.js 3D FX on every game state diff
  useEffect(() => {
    const prev = prevGameRef.current;
    prevGameRef.current = game;
    if (!prev || !game || dealActive) return;

    const prevById = new Map(prev.players.map((p) => [p.id, p]));
    const reserveDelta = game.treasuryReserve - prev.treasuryReserve;
    const gainers: { id: string; diff: number }[] = [];
    const losers: { id: string; diff: number }[] = [];
    const revealedIds: string[] = [];
    const eliminatedIds: string[] = [];

    for (const p of game.players) {
      const before = prevById.get(p.id);
      if (!before) continue;
      const diff = p.coins - before.coins;
      if (diff > 0) gainers.push({ id: p.id, diff });
      else if (diff < 0) losers.push({ id: p.id, diff: -diff });

      const prevRev = before.influence.filter((c) => c.faceUp).length;
      const nextRev = p.influence.filter((c) => c.faceUp).length;
      if (nextRev > prevRev) revealedIds.push(p.id);
      if (nextRev > prevRev && nextRev === p.influence.length) eliminatedIds.push(p.id);
    }

    const isStealTransfer = gainers.length === 1 && losers.length === 1 && gainers[0].diff === losers[0].diff;
    const prevKey = prev.pending ? `${prev.pending.actorId}:${prev.pending.action.id}:${prev.pending.action.targetId ?? ""}` : "";
    const nextKey = game.pending ? `${game.pending.actorId}:${game.pending.action.id}:${game.pending.action.targetId ?? ""}` : "";
    const newTargetedAct = game.pending?.action.targetId && nextKey !== prevKey ? game.pending : null;
    const newNonTargetClaim =
      game.pending && !game.pending.action.targetId && nextKey !== prevKey && (game.pending.action.id === "taxes" || game.pending.action.id === "exchange" || game.pending.action.id === "embezzle")
        ? game.pending
        : null;
    const newForeignAid = game.pending?.action.id === "foreignAid" && nextKey !== prevKey ? game.pending : null;
    const factionShifts = factionShiftsOnTransition(prev, game);
    const challengeVisual = challengeOutcomeTargetOnTransition(prev, game);
    const enteredExchange = game.phase === "exchange" && prev.phase !== "exchange";
    const assassinateLanded = game.phase === "loseInfluence" && prev.phase !== "loseInfluence" && game.loss?.reason === "assassinate";
    // A bluff the claimant cannot prove skips the prove phase, so its challenge only shows up in the loss.
    const caughtBluff = prev.phase === "challenge" && game.loss?.outcome === "claimantLost" && game.loss.challengerId
      ? { claimantId: game.loss.playerId, challengerId: game.loss.challengerId }
      : null;
    const newChallenge = (game.phase === "prove" || game.phase === "embezzleResponse") && prev.phase !== game.phase && game.currentChallenge ? game.currentChallenge : caughtBluff;
    const newBlockerId = game.pending?.blockerId && game.pending.blockerId !== prev.pending?.blockerId ? game.pending.blockerId : null;
    const justFinished = game.phase === "finished" && prev.phase !== "finished" && Boolean(game.winnerId);
    const challengeOutcome = game.loss?.outcome && game.loss.outcome !== prev.loss?.outcome ? game.loss.outcome : null;
    const iLost = !isSpectatorRef.current && game.winnerId !== myIdRef.current;
    const blockHeld = blockHeldOnTransition(prev, game);
    const turnPassedToOther =
      game.phase === "action" && game.turnNumber !== prev.turnNumber && game.currentPlayerId !== null && game.currentPlayerId !== myIdRef.current && !blockHeld;

    // 1. Play sounds synchronously (never cancelled by rAF or blocked by reduceMotion)
    const audibleReveals = revealedIds.filter((id) => !(assassinateLanded && game.loss?.playerId === id));
    if (audibleReveals.length > 0 && !justFinished) playCue("reveal", mutedRef.current);
    if (isStealTransfer) {
      playCue("steal", mutedRef.current, gainers[0].diff);
    } else {
      for (const g of gainers) playCue("coin", mutedRef.current, g.diff);
      for (const l of losers) playCue("coinPay", mutedRef.current, l.diff);
    }
    if (newTargetedAct) {
      if (newTargetedAct.action.id === "coup") playCue("coup", mutedRef.current);
      else if (newTargetedAct.action.id === "assassinate") playCue("assassinate", mutedRef.current);
      else if (newTargetedAct.action.id === "steal") playCue("stealCast", mutedRef.current);
      else if (newTargetedAct.action.id === "examine") playCue("examine", mutedRef.current);
    }
    if (newNonTargetClaim?.action.id === "taxes") playCue("taxClaim", mutedRef.current);
    if (newNonTargetClaim?.action.id === "exchange" && !enteredExchange) playCue("exchangeClaim", mutedRef.current);
    if (newNonTargetClaim?.action.id === "embezzle") playCue("embezzleClaim", mutedRef.current);
    if (factionShifts.length > 0) playCue("convert", mutedRef.current);
    if (enteredExchange) playCue("shuffle", mutedRef.current);
    if (assassinateLanded) {
      setAssassinationImpactId((id) => id + 1);
      playCue("assassinateHit", mutedRef.current);
    }
    if (newChallenge && !caughtBluff) playCue("challenge", mutedRef.current);
    // Embezzle claims having no Duke, so finding one (or conceding) exposes the claimant.
    if (challengeOutcome === "challengerLost") playCue("proven", mutedRef.current);
    else if (challengeOutcome) playCue("caught", mutedRef.current);
    if (newBlockerId) playCue("block", mutedRef.current);
    if (blockHeld) playCue("blockHeld", mutedRef.current);
    if (turnPassedToOther) playCue("turnPass", mutedRef.current);
    if (justFinished) playCue(iLost ? "defeat" : "win", mutedRef.current);
    else if (eliminatedIds.length > 0) playCue("eliminated", mutedRef.current);

    // Detect newly replaced hidden card (e.g. after proving a claim) so the player can flip it open
    if (game.phase === "finished") {
      setUnopenedSlots([]);
      setReplacementDraw(null);
      setReplacementQueue([]);
    } else {
      const prevSelf = prev.players.find((p) => p.id === myId);
      const nextSelf = game.players.find((p) => p.id === myId);
      if (prevSelf && nextSelf && prev.phase !== "exchange") {
        const newlyReplaced: number[] = [];
        const prevSelfByIndex = new Map(prevSelf.influence.map((c) => [c.index, c]));
        for (const card of nextSelf.influence) {
          const oldCard = prevSelfByIndex.get(card.index);
          if (oldCard && !card.faceUp && card.role && oldCard.role && card.role !== oldCard.role) {
            newlyReplaced.push(card.index);
          }
        }
        if (newlyReplaced.length > 0) {
          setUnopenedSlots((cur) => Array.from(new Set([...cur, ...newlyReplaced])));
          setReplacementQueue((cur) => [
            ...cur,
            ...newlyReplaced.flatMap((slotIndex) => {
              const role = nextSelf.influence.find((card) => card.index === slotIndex)?.role;
              return role ? [{ slotIndex, role }] : [];
            }),
          ]);
        }
      }
    }

    // 2. Trigger 3D visual FX when motion is enabled
    const fx = fxRef.current;
    if (!fx || reduceMotion) return;

    const raf = requestAnimationFrame(() => {
      const treasury = centerOf(document.querySelector(".table-board"));
      const reserve = centerOf(document.querySelector("[data-treasury-reserve]"));
      const seatPt = (id: string, sub?: string) => {
        const seat = document.querySelector(`[data-seat-player="${CSS.escape(id)}"]`);
        return centerOf(sub ? seat?.querySelector(sub) ?? seat ?? null : seat);
      };
      // Phones hide the hand's coin count and show coins on the seat only.
      const handCoinPt = centerOf(document.querySelector(".hand-coins")) ?? seatPt(myId, ".seat-coin");
      const pulseSeat = (id: string, cls: string) => {
        const seat = document.querySelector(`[data-seat-player="${CSS.escape(id)}"]`);
        if (!seat) return;
        seat.classList.remove(
          "fx-hit",
          "fx-threat",
          "fx-assassination-hit",
          "fx-gain",
          "fx-shield",
          "fx-steal-hit",
          "fx-challenger",
          "fx-challenge-hit",
          "fx-faction-loyalist",
          "fx-faction-reformist",
          "fx-proven",
          "fx-bluff-caught",
        );
        void (seat as HTMLElement).offsetWidth;
        seat.classList.add(cls);
        const duration = cls === "fx-threat" ? 1050 : cls === "fx-assassination-hit" ? 760 : 640;
        setTimeout(() => seat.classList.remove(cls), duration);
      };
      const shakeBoard = (heavy = false, smoothAssassination = false) => {
        const board = document.querySelector(".table-board");
        if (!board) return;
        board.classList.remove("fx-board-shake", "fx-board-shake-heavy", "fx-board-assassination");
        void (board as HTMLElement).offsetWidth;
        const cls = smoothAssassination ? "fx-board-assassination" : heavy ? "fx-board-shake-heavy" : "fx-board-shake";
        board.classList.add(cls);
        setTimeout(() => board.classList.remove(cls), smoothAssassination ? 620 : 420);
      };

      const reservePayer = reserveDelta > 0 ? losers.find((p) => p.diff === reserveDelta) : undefined;
      const reserveTaker = reserveDelta < 0 ? gainers.find((p) => p.diff === -reserveDelta) : undefined;
      if (reserve && reservePayer) {
        const from = seatPt(reservePayer.id, ".seat-coin");
        if (from) fx.spawnCoins(from, reserve, reserveDelta, "loss");
      }
      if (reserve && reserveTaker) {
        const to = seatPt(reserveTaker.id, ".seat-coin");
        if (to) fx.spawnCoins(reserve, to, -reserveDelta, "gain");
      }

      for (const revId of revealedIds) {
        if (assassinateLanded && game.loss?.playerId === revId) continue;
        const pt = seatPt(revId);
        pulseSeat(revId, "fx-hit");
        if (pt) fx.spawnAshDissolve(pt, eliminatedIds.includes(revId));
      }

      if (isStealTransfer) {
        const from = seatPt(losers[0].id, ".seat-coin");
        const to = seatPt(gainers[0].id, ".seat-coin");
        if (from && to) fx.spawnCoins(from, to, gainers[0].diff, "steal");
        if (gainers[0].id === myId && from && handCoinPt) fx.spawnCoins(from, handCoinPt, gainers[0].diff, "steal");
        pulseSeat(gainers[0].id, "fx-gain");
        pulseSeat(losers[0].id, "fx-hit");
      } else {
        for (const g of gainers) {
          if (reserveTaker?.id === g.id) continue;
          const to = seatPt(g.id, ".seat-coin");
          if (treasury && to) fx.spawnCoins(treasury, to, g.diff, "gain");
          if (g.id === myId && treasury && handCoinPt) fx.spawnCoins(treasury, handCoinPt, g.diff, "gain");
          pulseSeat(g.id, "fx-gain");
        }
        for (const l of losers) {
          if (reservePayer?.id === l.id) continue;
          const from = seatPt(l.id, ".seat-coin");
          if (from && treasury) fx.spawnCoins(from, treasury, l.diff, "loss");
        }
      }

      if (newTargetedAct && newTargetedAct.action.targetId) {
        const actId = newTargetedAct.action.id;
        const actorId = newTargetedAct.actorId;
        const targetId = newTargetedAct.action.targetId;
        const from = seatPt(actorId);
        const to = seatPt(targetId);
        if (actId === "coup") {
          if (from && to) fx.spawnCoup(from, to);
          setTimeout(() => {
            pulseSeat(targetId, "fx-hit");
            shakeBoard(true);
          }, 320);
        } else if (actId === "assassinate") {
          if (from && to) fx.spawnAssassinate(from, to);
          setTimeout(() => pulseSeat(targetId, "fx-threat"), 440);
        } else if (actId === "steal") {
          if (from && to) fx.spawnSteal(from, to);
          setTimeout(() => pulseSeat(targetId, "fx-steal-hit"), 180);
          setTimeout(() => pulseSeat(actorId, "fx-gain"), 540);
        } else if (actId === "examine") {
          if (from && to) fx.spawnExamine(from, to);
          else if (to) fx.spawnRoleAura(to, 0xe69c4c);
          setTimeout(() => pulseSeat(targetId, "fx-challenge-hit"), 280);
        }
      }

      if (newForeignAid) {
        const pt = seatPt(newForeignAid.actorId);
        if (pt) fx.spawnForeignAidPulse(pt);
      }

      if (newNonTargetClaim) {
        const pt = seatPt(newNonTargetClaim.actorId);
        if (pt) {
          if (newNonTargetClaim.action.id === "embezzle") {
            if (reserve) fx.spawnEmbezzle(reserve, pt);
            else fx.spawnRoleAura(pt, 0xe69c4c);
          } else {
            const aura = newNonTargetClaim.action.id === "taxes" ? 0xa967d7 : 0x76b874;
            fx.spawnRoleAura(pt, aura);
          }
        }
      }

      for (const shift of factionShifts) {
        const pt = seatPt(shift.id);
        if (pt) fx.spawnFactionShift(pt, shift.faction);
        pulseSeat(shift.id, shift.faction === "loyalist" ? "fx-faction-loyalist" : "fx-faction-reformist");
      }

      if (enteredExchange && game.pending) {
        const pt = seatPt(game.pending.actorId);
        if (treasury && pt) fx.spawnExchangeSwirl(treasury, pt);
        else if (pt) fx.spawnRoleAura(pt, 0x76b874);
      }

      if (assassinateLanded && game.loss) {
        const to = seatPt(game.loss.playerId);
        if (to) fx.spawnAssassinateSlash(to);
        pulseSeat(game.loss.playerId, "fx-assassination-hit");
        shakeBoard(false, true);
      }

      if (newChallenge) {
        const from = seatPt(newChallenge.challengerId);
        const to = seatPt(newChallenge.claimantId);
        if (from && to) fx.spawnChallenge(from, to);
        pulseSeat(newChallenge.claimantId, "fx-challenge-hit");
        pulseSeat(newChallenge.challengerId, "fx-challenger");
      }

      if (challengeVisual) {
        const pt = seatPt(challengeVisual.playerId);
        if (challengeVisual.kind === "proven") {
          if (pt) fx.spawnProofSeal(pt);
          pulseSeat(challengeVisual.playerId, "fx-proven");
        } else {
          if (pt) fx.spawnBluffShatter(pt);
          pulseSeat(challengeVisual.playerId, "fx-bluff-caught");
        }
      }

      if (newBlockerId) {
        const pt = seatPt(newBlockerId);
        if (pt) fx.spawnBlockShield(pt);
        pulseSeat(newBlockerId, "fx-shield");
      }

      if (blockHeld && prev.pending?.blockerId) {
        const pt = seatPt(prev.pending.blockerId);
        if (pt) fx.spawnBlockHeld(pt);
        pulseSeat(prev.pending.blockerId, "fx-shield");
      }

      if (justFinished && game.winnerId) {
        const winPt = seatPt(game.winnerId);
        if (!iLost) fx.spawnVictory(winPt);
        pulseSeat(game.winnerId, "fx-gain");
      }
    });

    return () => cancelAnimationFrame(raf);
  }, [game, myId, reduceMotion, dealActive]);

  useEffect(() => {
    if (dealActive || game?.phase === "finished" || replacementDraw || replacementQueue.length === 0) return;
    const [next, ...remaining] = replacementQueue;
    setReplacementQueue(remaining);
    setReplacementDraw({ ...next, id: ++replacementDrawSequenceRef.current });
  }, [dealActive, game?.phase, replacementDraw, replacementQueue]);

  const saveSoloState = useCallback((eng: GameState, playerName: string, pCount: number, fSeat: number, matchId = soloMatchIdRef.current) => {
    try {
      sessionStorage.setItem(
        "court-solo-state",
        JSON.stringify({ engine: eng, name: playerName, playerCount: pCount, firstSeat: fSeat, matchId }),
      );
    } catch {
      /* Storage optional */
    }
  }, []);

  const syncSoloView = useCallback((eng: GameState, playerName = name, pCount = playerCount, fSeat = firstSeat) => {
    const view = viewGameForPlayer(eng, LOCAL_ID);
    saveSoloState(eng, playerName, pCount, fSeat);
    setGame(view);
  }, [name, playerCount, firstSeat, saveSoloState]);

  const runSoloStep = useCallback((fn: (eng: GameState) => void, cue: CueKind | null = "tap") => {
    const eng = engineRef.current;
    if (!eng) return;
    try {
      fn(eng);
      if (cue) playCue(cue, mutedRef.current);
      syncSoloView(eng);
    } catch (err) {
      showToast(localizeError(err instanceof Error ? err.message : undefined, langRef.current) || t("error"));
    }
  }, [syncSoloView, showToast, t]);

  // Solo bot turn scheduler. Bots wait while the player is still drawing or flipping a replacement card.
  const replacementPending = replacementDraw !== null || replacementQueue.length > 0;
  useEffect(() => {
    window.clearTimeout(botTimerRef.current);
    if (screen !== "game" || roomId || dealActive || replacementPending || !engineRef.current || !game || game.phase === "finished") return;
    const eng = engineRef.current;
    let task: ((g: GameState) => void) | null = null;
    if (eng.phase === "action") {
      const actor = eng.players[eng.turnIndex];
      if (actor?.isBot) task = (g) => submitAction(g, actor.id, botChooseAction(g, actor.id));
    } else if (eng.currentResponderId) {
      const responder = eng.players.find((p) => p.id === eng.currentResponderId);
      if (responder?.isBot) {
        if (eng.phase === "chooseFaction") task = (g) => chooseStartingFaction(g, responder.id, botChooseStartingFaction(g, responder.id));
        else if (eng.phase === "challenge") task = (g) => respondChallenge(g, responder.id, botShouldChallenge(g, responder.id) ? "challenge" : "pass");
        else if (eng.phase === "block") {
          const dec = botChooseBlock(eng, responder.id);
          task = (g) => respondBlock(g, responder.id, dec.choice, dec.role ?? null);
        } else if (eng.phase === "prove") {
          const dec = botChooseProof(eng, responder.id);
          task = (g) => answerChallenge(g, responder.id, dec.decision, dec.slotIndex ?? null);
        } else if (eng.phase === "loseInfluence") task = (g) => chooseInfluence(g, responder.id, botChooseLoss(g, responder.id));
        else if (eng.phase === "exchange") task = (g) => completeExchange(g, responder.id, botChooseExchange(g, responder.id));
        else if (eng.phase === "examineSelect") task = (g) => chooseExamineCard(g, responder.id, botChooseExamineCard(g, responder.id));
        else if (eng.phase === "examine") task = (g) => completeExamine(g, responder.id, botChooseExamine(g, responder.id));
        else if (eng.phase === "embezzleResponse") task = (g) => respondEmbezzle(g, responder.id, botChooseEmbezzleResponse(g, responder.id));
      }
    }
    if (task) {
      const fn = task;
      const delay = soloFastBots ? 170 + Math.random() * 140 : 540 + Math.random() * 420;
      botTimerRef.current = window.setTimeout(() => runSoloStep(fn, eng.phase === "challenge" ? null : "tap"), delay);
    }
    return () => window.clearTimeout(botTimerRef.current);
  }, [screen, roomId, dealActive, replacementPending, game, runSoloStep, soloFastBots]);

  const clearRoomSession = useCallback((code?: string | null) => {
    const id = code || roomId || sessionStorage.getItem("court-room-id");
    sessionStorage.removeItem("court-player-id");
    sessionStorage.removeItem("court-session-token");
    sessionStorage.removeItem("court-room-id");
    if (id) {
      try {
        localStorage.removeItem(`court-room-player:${id.toUpperCase()}`);
        localStorage.removeItem(`court-room-token:${id.toUpperCase()}`);
      } catch {}
    }
  }, [roomId]);

  const sendRoom = useCallback((type: string, payload: Record<string, unknown> = {}) => {
    const sock = socketRef.current;
    if (!sock || sock.readyState !== WebSocket.OPEN) {
      showToast(t("reconnecting"));
      return false;
    }
    try {
      sock.send(JSON.stringify({ type, ...payload }));
      return true;
    } catch {
      showToast(t("reconnecting"));
      return false;
    }
  }, [showToast, t]);

  const sendReaction = useCallback((emoji: string) => {
    if (roomId) {
      sendRoom("reaction", { emoji });
      return;
    }
    const reactionId = Date.now() + Math.random();
    setSeatReactions((prev) => ({ ...prev, [myId]: { id: reactionId, emoji } }));
    window.setTimeout(() => {
      setSeatReactions((prev) => (
        prev[myId]?.id === reactionId
          ? Object.fromEntries(Object.entries(prev).filter(([playerId]) => playerId !== myId))
          : prev
      ));
    }, 2200);
  }, [roomId, sendRoom, myId]);

  const connectRoom = useCallback((mode: "create" | "join" | "spectate" | "resume", args: { name?: string; roomCode?: string; roomId?: string; sessionToken?: string; soft?: boolean; isPublic?: boolean; botDifficulty?: BotDifficulty }) => {
    sessionStorage.removeItem("court-solo-state");
    suppressReconnectRef.current = false;
    window.clearTimeout(reconnectTimerRef.current);
    if (mode !== "resume") reconnectAttemptRef.current = 0;
    if (mode === "resume") {
      setScreen((prev) => (prev === "game" ? prev : "lobby"));
    } else {
      setLobby(null);
      setRosterPlayers([]);
      setGame(null);
      latestGameRef.current = null;
      if (mode !== "spectate") setIsSpectator(false);
    }
    showToast(TEXT[langRef.current].connect, false);
    setJoinPending(null);
    setJoinRequests([]);
    // Local to this connection: a code joiner that drops while waiting has no seat to resume.
    let waitingByCode = false;
    let sentResume = false;

    const prevSock = socketRef.current;
    const protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const socket = new WebSocket(`${protocol}//${location.host}${appBasePath()}ws`);
    socketRef.current = socket;
    // Explicit dispose path for this connection: stop the ping timer and close the socket.
    // Invoked by the unmount cleanup effect below; socketRef.current is nulled first so the
    // socket's own close handler never schedules a reconnect for a disposed connection.
    disposeSocketRef.current = () => {
      window.clearInterval(pingTimerRef.current);
      pingTimerRef.current = 0;
      socketRef.current = null;
      try { socket.close(1000, "Component unmounted"); } catch {}
    };
    if (prevSock && prevSock !== socket && (prevSock.readyState === WebSocket.OPEN || prevSock.readyState === WebSocket.CONNECTING)) {
      try { prevSock.close(1000, "Superseded"); } catch {}
    }

    let pingTimer = 0;
    let awaitingPong = false;

    socket.addEventListener("open", () => {
      if (socketRef.current !== socket) return;
      pingTimer = window.setInterval(() => {
        if (socket.readyState !== WebSocket.OPEN) return;
        if (awaitingPong) {
          // Half-open connection: no pong/message arrived since the last ping; force reconnect to resync state.
          try { socket.close(4000, "Ping timeout"); } catch {}
          return;
        }
        awaitingPong = true;
        socket.send(JSON.stringify({ type: "ping" }));
      }, 15_000);
      pingTimerRef.current = pingTimer;
      const existingToken = args.sessionToken || sessionStorage.getItem("court-session-token");
      const existingRoom = args.roomId || sessionStorage.getItem("court-room-id");
      // A resume without a token still goes out so the server answers "expired" and the session is cleared.
      if (mode === "resume" || (mode !== "spectate" && existingToken && existingRoom && args.roomCode === existingRoom)) {
        sentResume = true;
        socket.send(JSON.stringify({ type: "resume", sessionToken: existingToken ?? "", roomId: existingRoom ?? "", soft: Boolean(args.soft) }));
      } else if (mode === "create") {
        socket.send(JSON.stringify({ type: "create", name: args.name, isPublic: Boolean(args.isPublic), botDifficulty: args.botDifficulty ?? "normal" }));
      } else if (mode === "join") {
        socket.send(JSON.stringify({ type: "join", name: args.name, roomId: args.roomCode }));
      } else if (mode === "spectate") {
        socket.send(JSON.stringify({ type: "spectate", name: args.name, roomId: args.roomCode }));
      }
    });

    socket.addEventListener("message", (event) => {
      if (socketRef.current !== socket) return;
      awaitingPong = false;
      let data: Record<string, unknown>;
      try { data = JSON.parse(String(event.data)); } catch { return; }
      const sessionPlayerId = sessionStorage.getItem("court-player-id");

      if (data.type === "join-pending") {
        waitingByCode = mode !== "spectate";
        setJoinPending({ by: mode === "spectate" ? "spectator" : "code", forGame: Boolean(data.waitingForGame) });
        setToast(null);
      } else if (data.type === "join-denied") {
        setJoinPending(null);
        // A code joiner holds no seat on this socket, whether or not it got as far as waiting.
        if (mode === "join") {
          waitingByCode = false;
          socketRef.current = null;
          socket.close();
        }
        showToast(localizeError(String(data.message || ""), langRef.current) || TEXT[langRef.current].error);
      } else if (data.type === "join-request") {
        const requestId = String(data.requestId || "");
        setJoinRequests((prev) => [...prev.filter((item) => item.requestId !== requestId), { requestId, name: String(data.name || "") }]);
        playCue("turnPrompt", mutedRef.current);
      } else if (data.type === "join-request-resolved") {
        setJoinRequests((prev) => prev.filter((item) => item.requestId !== data.requestId));
      } else if (data.type === "joined") {
        waitingByCode = false;
        setJoinPending(null);
        setJoinRequests([]);
        reconnectAttemptRef.current = 0;
        const rId = String(data.roomId);
        const pId = String(data.playerId);
        const spec = Boolean(data.isSpectator);
        isSpectatorRef.current = spec;
        setIsSpectator(spec);
        setRoomId(rId);
        setMyId(pId);
        setIsHost(Boolean(data.isHost));
        setLivekitEnabled(Boolean(data.livekitEnabled));
        if (!spec) {
          const token = typeof data.sessionToken === "string" ? data.sessionToken : "";
          sessionStorage.setItem("court-player-id", pId);
          sessionStorage.setItem("court-room-id", rId);
          // The resume token only reclaims a seat in one short-lived room (no account). An XSS could read it from the
          // `joined` socket message anyway, and an HttpOnly cookie would merge per-tab seats, so web storage is kept.
          // react-doctor-disable-next-line react-doctor/auth-token-in-web-storage
          if (token) sessionStorage.setItem("court-session-token", token);
          try {
            localStorage.setItem(`court-room-player:${rId.toUpperCase()}`, pId);
            if (token) localStorage.setItem(`court-room-token:${rId.toUpperCase()}`, token);
          } catch {}
        } else {
          setDealActive(false);
        }
        history.replaceState(null, "", `${appBasePath()}?room=${encodeURIComponent(rId)}`);
        setToast(null);
      } else if (data.type === "livekit-ticket") {
        const pId = sessionPlayerId || myIdRef.current || "";
        void ensureLiveMedia().then((client) => client.connect(String(data.url), String(data.token), pId));
      } else if (data.type === "resume-declined") {
        suppressReconnectRef.current = true;
        socket.close();
        socketRef.current = null;
        setJoinPending(null);
        setJoinRequests([]);
        setRoomId(null);
        setRoomHostId("");
        setLobby(null);
        setRosterPlayers([]);
        setToast(null);
        setSetupTab("join");
        setScreen("setup");
      } else if (data.type === "lobby") {
        reconnectAttemptRef.current = 0;
        const lobbyMsg = data as unknown as LobbyData;
        setRoomId(lobbyMsg.roomId);
        setLobby(lobbyMsg);
        setRosterPlayers(lobbyMsg.players.map((p) => ({ id: p.id, name: p.name })));
        setRoomHostId(lobbyMsg.hostId);
        setIsHost(!isSpectatorRef.current && lobbyMsg.hostId === (sessionPlayerId || myIdRef.current));
        setLivekitEnabled(Boolean(lobbyMsg.livekitEnabled));
        setSpectatorCount(Array.isArray(lobbyMsg.spectators) ? lobbyMsg.spectators.length : 0);
        if (lobbyMsg.scores) setScores(lobbyMsg.scores);
        if (typeof lobbyMsg.roundNumber === "number") setRoundNumber(lobbyMsg.roundNumber);
        if (Array.isArray(lobbyMsg.chat)) setChatMessages(lobbyMsg.chat);
        if (Array.isArray(lobbyMsg.history)) setMatchHistory(lobbyMsg.history);
        setLobbyFirstId((prev) => (prev === "random" || (prev && lobbyMsg.players.some((p) => p.id === prev)) ? prev : "random"));
        setScreen("lobby");
      } else if (data.type === "roster") {
        if (typeof data.hostId === "string") {
          setRoomHostId(data.hostId);
          setIsHost(!isSpectatorRef.current && data.hostId === (sessionPlayerId || myIdRef.current));
        }
        if (typeof data.livekitEnabled === "boolean") setLivekitEnabled(data.livekitEnabled);
        if (Array.isArray(data.spectators)) setSpectatorCount(data.spectators.length);
        if (Array.isArray(data.players)) {
          setRosterPlayers(
            (data.players as { id?: unknown; name?: unknown }[])
              .filter((p) => typeof p.id === "string" && typeof p.name === "string")
              .map((p) => ({ id: String(p.id), name: String(p.name) })),
          );
        }
      } else if (data.type === "kicked") {
        suppressReconnectRef.current = true;
        socket.close();
        socketRef.current = null;
        clearRoomSession();
        setJoinPending(null);
        setJoinRequests([]);
        setRoomId(null);
        setRoomHostId("");
        setIsSpectator(false);
        setLobby(null);
        setRosterPlayers([]);
        setGame(null);
        latestGameRef.current = null;
        setScreen("setup");
        showToast(m["app.kicked_by_host"]());
      } else if (data.type === "reaction") {
        const pId = String(data.playerId || "");
        const emoji = String(data.emoji || "");
        if (pId && emoji) {
          if (data.isSpectator) {
            showToast(`${String(data.playerName || "Spectator")}: ${emoji}`, false);
          } else {
            const rid = Date.now() + Math.random();
            setSeatReactions((prev) => ({ ...prev, [pId]: { id: rid, emoji } }));
            window.setTimeout(() => {
              setSeatReactions((prev) => (prev[pId]?.id === rid ? Object.fromEntries(Object.entries(prev).filter(([k]) => k !== pId)) : prev));
            }, 2200);
          }
        }
      } else if (data.type === "chat") {
        const entry = data.entry as ChatEntry | undefined;
        if (entry && typeof entry.text === "string") {
          setChatMessages((prev) => [...prev.filter((item) => item.id !== entry.id), entry].slice(-40));
        }
      } else if (data.type === "state") {
        reconnectAttemptRef.current = 0;
        const nextState = data.state as GameView;
        const prevState = latestGameRef.current;
        latestGameRef.current = nextState;
        const nextDeadline =
          typeof data.turnRemainingMs === "number"
            ? Date.now() + Math.max(0, data.turnRemainingMs)
            : typeof data.turnDeadline === "number"
              ? data.turnDeadline
              : null;
        setTurnDeadline(nextDeadline);
        setAfkIds(Array.isArray(data.afkIds) ? data.afkIds.map(String) : []);
        if (typeof data.spectatorCount === "number") setSpectatorCount(data.spectatorCount);
        if (data.scores && typeof data.scores === "object") setScores(data.scores as Record<string, number>);
        if (typeof data.roundNumber === "number") setRoundNumber(data.roundNumber);
        if (Array.isArray(data.history)) setMatchHistory(data.history as MatchRecord[]);
        if (Array.isArray(data.chat)) setChatMessages(data.chat as ChatEntry[]);
        if (typeof data.hostId === "string") {
          setRoomHostId(data.hostId);
          setIsHost(!isSpectatorRef.current && data.hostId === (sessionPlayerId || myIdRef.current));
        }
        if (!isSpectatorRef.current && (!prevState || prevState.phase === "finished") && nextState.turnNumber === 1 && nextState.phase !== "finished") {
          resetMatchTracking();
          setUnopenedSlots([]);
          setReplacementDraw(null);
          setReplacementQueue([]);
          setSelectedAction("income");
          setSelectedTarget("");
          setDealActive(true);
        }
        setGame(nextState);
        setScreen("game");
      } else if (data.type === "error") {
        const msg = String(data.message || "");
        if (msg.includes("expired") && sentResume) {
          suppressReconnectRef.current = true;
          socket.close();
          socketRef.current = null;
          clearRoomSession();
          setJoinPending(null);
          setJoinRequests([]);
          setRoomId(null);
          setLobby(null);
          setRosterPlayers([]);
          setGame(null);
          setScreen("setup");
        }
        showToast(localizeError(msg, langRef.current) || TEXT[langRef.current].error);
      }
    });

    socket.addEventListener("close", (ev) => {
      window.clearInterval(pingTimer);
      if (pingTimerRef.current === pingTimer) pingTimerRef.current = 0;
      if (socketRef.current !== socket) return;
      setJoinPending(null);
      setJoinRequests([]);
      if (waitingByCode) {
        socketRef.current = null;
        showToast(TEXT[langRef.current].joinLost);
        return;
      }
      if (ev.code === 4001 || ev.code === 4002 || ev.reason === "Session resumed in another tab" || ev.reason === "Removed by host") {
        suppressReconnectRef.current = true;
        return;
      }
      if (suppressReconnectRef.current || !sessionStorage.getItem("court-room-id")) return;
      showToast(TEXT[langRef.current].reconnecting, false);
      window.clearTimeout(reconnectTimerRef.current);
      const delayMs = computeReconnectDelayMs(reconnectAttemptRef.current);
      reconnectAttemptRef.current += 1;
      reconnectTimerRef.current = window.setTimeout(() => connectRoom("resume", {}), delayMs);
    });
  }, [clearRoomSession, showToast, resetMatchTracking, ensureLiveMedia]);

  // Trigger an immediate resume attempt when browser connectivity recovers
  useEffect(() => {
    const onOnline = () => {
      if (suppressReconnectRef.current || !sessionStorage.getItem("court-room-id")) return;
      const sock = socketRef.current;
      if (sock && (sock.readyState === WebSocket.OPEN || sock.readyState === WebSocket.CONNECTING)) return;
      reconnectAttemptRef.current = 0;
      window.clearTimeout(reconnectTimerRef.current);
      connectRoom("resume", {});
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [connectRoom]);

  // Disconnect the room socket, stop its ping timer, and cancel any pending reconnect timer when the component unmounts
  useEffect(() => {
    return () => {
      window.clearTimeout(reconnectTimerRef.current);
      disposeSocketRef.current?.();
      disposeSocketRef.current = null;
    };
  }, []);

  // Restore session on reload (Online Room OR Solo Game). Runs once per mount: connectRoom changes identity
  // whenever roomId changes, and re-running this after a declined resume would reconnect in a tight loop.
  // A remount (React StrictMode in development) runs it again, which is needed because the unmount cleanup
  // above disposes the socket the first run opened.
  const connectRoomRef = useRef(connectRoom);
  const saveSoloStateRef = useRef(saveSoloState);
  useEffect(() => {
    const connectRoom = connectRoomRef.current;
    const saveSoloState = saveSoloStateRef.current;
    const urlRoom = (new URL(location.href).searchParams.get("room") || "").trim().toUpperCase();
    const sessionRoom = (sessionStorage.getItem("court-room-id") || "").trim().toUpperCase();
    const sessionPlayer = sessionStorage.getItem("court-player-id");
    const sessionToken = sessionStorage.getItem("court-session-token");
    if (sessionRoom && sessionPlayer && sessionToken && /^[a-z0-9]+$/i.test(sessionRoom) && (!urlRoom || urlRoom === sessionRoom)) {
      setRoomId(sessionRoom);
      setMyId(sessionPlayer);
      connectRoom("resume", { roomId: sessionRoom, sessionToken });
      return;
    }
    if (urlRoom && /^[a-z0-9]+$/i.test(urlRoom)) {
      let savedPlayer: string | null = null;
      let savedToken: string | null = null;
      try {
        savedPlayer = localStorage.getItem(`court-room-player:${urlRoom}`);
        savedToken = localStorage.getItem(`court-room-token:${urlRoom}`);
      } catch {}
      if (savedPlayer && savedToken) {
        setRoomId(urlRoom);
        setMyId(savedPlayer);
        connectRoom("resume", { roomId: urlRoom, sessionToken: savedToken, soft: true });
        return;
      }
      return;
    }
    const savedSolo = sessionStorage.getItem("court-solo-state");
    if (savedSolo) {
      try {
        const parsed = JSON.parse(savedSolo) as { engine?: GameState; name?: string; playerCount?: number; firstSeat?: number; matchId?: string };
        if (parsed.engine && Array.isArray(parsed.engine.players)) {
          if (!parsed.engine.claimHistory) parsed.engine.claimHistory = {};
          if (!parsed.engine.botDifficulty) parsed.engine.botDifficulty = "normal";
          const restoredMatchId = parsed.matchId || (parsed.engine.phase === "finished"
            ? `solo-legacy:${parsed.engine.players.map((p) => p.id).join(",")}:t${parsed.engine.turnNumber}:w${parsed.engine.winnerId ?? ""}`
            : `solo:${crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`}`);
          const restoredName = parsed.name || "";
          const restoredCount = Number(parsed.playerCount || parsed.engine.players.length);
          const restoredFirst = typeof parsed.firstSeat === "number" ? parsed.firstSeat : -1;
          soloMatchIdRef.current = restoredMatchId;
          engineRef.current = parsed.engine;
          saveSoloState(parsed.engine, restoredName, restoredCount, restoredFirst, restoredMatchId);
          setName(restoredName);
          setPlayerCount(restoredCount);
          setFirstSeat(restoredFirst);
          setSoloReformation(Boolean(parsed.engine.reformation));
          setSoloBotDifficulty(parsed.engine.botDifficulty);
          setMyId(LOCAL_ID);
          setRoomId(null);
          setGame(viewGameForPlayer(parsed.engine, LOCAL_ID));
          setScreen("game");
        }
      } catch {
        sessionStorage.removeItem("court-solo-state");
      }
    }
  }, []);

  const cancelJoin = useCallback(() => {
    const sock = socketRef.current;
    if (sock?.readyState === WebSocket.OPEN) sock.send(JSON.stringify({ type: "join-cancel" }));
    if (joinPending?.by === "code") {
      // Null first, so the close handler treats this socket as disposed.
      socketRef.current = null;
      sock?.close();
    }
    setJoinPending(null);
  }, [joinPending]);

  const restartGame = useCallback(() => {
    window.clearTimeout(botTimerRef.current);
    window.clearTimeout(reconnectTimerRef.current);
    reconnectAttemptRef.current = 0;
    void liveMediaRef.current?.disconnect();
    if (socketRef.current) {
      suppressReconnectRef.current = true;
      if (socketRef.current.readyState === WebSocket.OPEN) {
        try { socketRef.current.send(JSON.stringify({ type: "leave" })); } catch {}
      }
      socketRef.current.close();
      socketRef.current = null;
    }
    clearRoomSession();
    sessionStorage.removeItem("court-solo-state");
    history.replaceState(null, "", location.pathname);
    engineRef.current = null;
    prevGameRef.current = null;
    latestGameRef.current = null;
    setRoomId(null);
    setRoomHostId("");
    setIsSpectator(false);
    setSpectatorCount(0);
    setMyId(LOCAL_ID);
    setLobby(null);
    setRosterPlayers([]);
    setGame(null);
    setTurnDeadline(null);
    setAfkIds([]);
    setScores({});
    setRoundNumber(1);
    setSeatReactions({});
    setChatMessages([]);
    setJoinPending(null);
    setJoinRequests([]);
    setChatOpen(false);
    setUnreadChat(0);
    setMatchHistory([]);
    setUnopenedSlots([]);
    setReplacementDraw(null);
    setReplacementQueue([]);
    setDealActive(false);
    setSelectedAction("income");
    setSelectedTarget("");
    setToast(null);
    setScreen("setup");
  }, [clearRoomSession]);

  /** Deals a fresh solo table from the current setup choices: seat count, starter, mode and bot difficulty. Seats are drawn at random unless `seatOrder` lists the player ids to keep. */
  const startSoloGame = useCallback((cleanName: string, seatOrder?: string[]) => {
    const defs = [{ id: LOCAL_ID, name: cleanName, isBot: false }];
    BOT_NAMES.slice(0, playerCount - 1).forEach((botName, i) => defs.push({ id: `bot-${i + 1}`, name: botName, isBot: true }));
    const starterIdx = firstSeat < 0 ? Math.floor(Math.random() * defs.length) : Math.min(firstSeat, defs.length - 1);
    const starter = defs[starterIdx] ?? defs[0];
    // With the animation off nothing is shown, so nothing is drawn from the bag either.
    const shuffle = shuffleSetting === "off" ? null : drawShuffle(shuffleSetting, storedShuffleBag());
    if (shuffle) localStorage.setItem("court-shuffle-bag", JSON.stringify(shuffle.bag));
    const seated = seatOrder
      ? [...defs].sort((a, b) => seatOrder.indexOf(a.id) - seatOrder.indexOf(b.id))
      : shuffleSeats(defs);
    const eng = createGame(seated, starter.id, undefined, { reformation: soloReformation, botDifficulty: soloBotDifficulty, shuffleStyle: shuffle?.style });
    engineRef.current = eng;
    prevGameRef.current = null;
    soloMatchIdRef.current = `solo:${crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`}`;
    resetMatchTracking();
    setIsSpectator(false);
    setRoomId(null);
    setMyId(LOCAL_ID);
    setSelectedAction("income");
    setSelectedTarget("");
    setToast(null);
    syncSoloView(eng, cleanName, playerCount, firstSeat);
    setScreen("game");
    setDealActive(true);
  }, [playerCount, firstSeat, soloReformation, soloBotDifficulty, shuffleSetting, resetMatchTracking, syncSoloView]);

  /** Another solo round keeps the same name, seats and table settings instead of going back to setup. */
  const playAgainSolo = useCallback(() => {
    const cleanName = name.trim().slice(0, 22);
    const seatOrder = engineRef.current?.players.map((player) => player.id);
    restartGame();
    if (cleanName) startSoloGame(cleanName, seatOrder);
  }, [name, restartGame, startSoloGame]);

  const handleSetupSubmit = useCallback((event: FormEvent) => {
    event.preventDefault();
    const cleanName = name.trim().slice(0, 22);
    if (!cleanName) return showToast(t("namePlaceholder"));
    if (setupTab === "solo") {
      startSoloGame(cleanName);
    } else if (setupTab === "create") {
      connectRoom("create", { name: cleanName, isPublic: createPublic, botDifficulty: createBotDifficulty });
    } else {
      const code = roomCodeInput.trim().toUpperCase();
      if (!code) return showToast(t("joinError"));
      connectRoom("join", { name: cleanName, roomCode: code });
    }
  }, [
    name,
    showToast,
    t,
    setupTab,
    startSoloGame,
    createPublic,
    createBotDifficulty,
    connectRoom,
    roomCodeInput,
  ]);

  // Auto-open TurnModal whenever a new turn or decision prompt starts (disabled for spectators)
  const isWinner = game?.phase === "finished";
  const myTurn = Boolean(!isSpectator && game && game.currentPlayerId === myId);
  const humanResponder = Boolean(!isSpectator && game && game.currentResponderId === myId);
  const isMyAction = Boolean(game && !isWinner && game.phase === "action" && myTurn);
  const isMyResponse = Boolean(game && !isWinner && humanResponder);
  const needsMyInput = isMyAction || isMyResponse;

  // Safe Auto-Pass during non-Embezzle challenge windows when enabled by the player
  useEffect(() => {
    if (!autoPassChallenge || isSpectator || dealActive || !game) return;
    if (game.phase !== "challenge" || game.currentResponderId !== myId || game.challengeContext === "embezzle") return;
    const timer = window.setTimeout(() => {
      if (roomId) sendRoom("challenge", { decision: "pass" });
      else runSoloStep((g) => respondChallenge(g, LOCAL_ID, "pass"), null);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [autoPassChallenge, isSpectator, dealActive, game, myId, roomId, sendRoom, runSoloStep]);

  // Track bluff/challenge outcomes and persist final local match stats once per game
  useEffect(() => {
    if (!game || isSpectator) return;
    if (activeBluffRef.current) {
      if (game.phase === "loseInfluence" && game.loss?.outcome === "claimantLost" && game.loss.playerId === myId) {
        activeBluffRef.current = false;
      } else if (game.phase === "action" || game.phase === "finished") {
        matchDeltaRef.current.bluffsSurvived += 1;
        activeBluffRef.current = false;
      }
    }
    if (activeChallengeRef.current) {
      if (game.phase === "loseInfluence" && game.loss?.outcome === "claimantLost") {
        matchDeltaRef.current.challengesWon += 1;
        activeChallengeRef.current = false;
      } else if (game.phase === "loseInfluence" || game.phase === "action" || game.phase === "finished") {
        activeChallengeRef.current = false;
      }
    }
    // A player who joined after the round ended still sees its summary, but it was not their match to record.
    if (game.phase === "finished" && game.winnerId && game.players.some((p) => p.id === myId)) {
      const key = roomId
        ? `room:${roomId}:r${roundNumber}:t${game.turnNumber}:w${game.winnerId}`
        : (soloMatchIdRef.current || `solo:t${game.turnNumber}:w${game.winnerId}`);
      if (recordedMatchKeyRef.current === key) return;
      recordedMatchKeyRef.current = key;
      const winnerName = game.players.find((p) => p.id === game.winnerId)?.name ?? "";
      const delta = matchDeltaRef.current;
      setPlayerStats(
        recordFinishedMatch(
          playerStatsRef.current,
          {
            mode: game.reformation ? "reformation" : "classic",
            channel: roomId ? "online" : "solo",
            won: game.winnerId === myId,
            players: game.players.length,
            turns: game.turnNumber,
            winnerName,
          },
          delta,
          key,
        ),
      );
    }
  }, [game, isSpectator, myId, roomId, roundNumber]);

  const promptKey = useMemo(
    () => (needsMyInput && game ? `${game.turnNumber}:${game.phase}:${game.currentPlayerId}:${game.currentResponderId ?? ""}` : ""),
    [needsMyInput, game],
  );

  useEffect(() => {
    if (dealActive) return;
    if (promptKey && promptKey !== lastPromptKeyRef.current) {
      lastPromptKeyRef.current = promptKey;
      setTurnModalHidden(false);
      const isUrgentPrompt = game && (game.phase === "block" || game.phase === "challenge" || game.phase === "prove" || game.phase === "loseInfluence" || game.phase === "examineSelect" || game.phase === "examine" || game.phase === "embezzleResponse");
      const isAssassinationLoss = game?.phase === "loseInfluence" && game.loss?.reason === "assassinate";
      if (!isAssassinationLoss) playCue(isUrgentPrompt ? "alertPrompt" : "turnPrompt", mutedRef.current);
    } else if (!promptKey) {
      lastPromptKeyRef.current = "";
      setTurnModalHidden(false);
    }
  }, [promptKey, dealActive, game]);

  const showTurnModal = needsMyInput && !turnModalHidden && !dealActive;

  const confirmLeaveAndRestart = useCallback(() => {
    const activeMatch = !isSpectator && screen === "game" && game?.phase !== "finished";
    const inLobby = !isSpectator && screen === "lobby";
    if (activeMatch || inLobby) {
      const msg = roomId ? m["app.confirm_leave_room"]() : m["app.confirm_leave_match"]();
      if (!window.confirm(msg)) return;
    }
    restartGame();
  }, [screen, game?.phase, lang, roomId, restartGame, isSpectator]);

  // Close the chat drawer with Escape and close the header menus on outside click / Escape.
  // Modals handle their own Escape (see ModalDialog), which also picks the top one of a stack.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const openMenu = [audioMenuRef.current, gameMenuRef.current].find((menu) => menu?.open);
      if (openMenu) {
        openMenu.open = false;
        return;
      }
      if (chatOpen) setChatOpen(false);
    };
    const onPointerDown = (event: PointerEvent) => {
      for (const menu of [audioMenuRef.current, gameMenuRef.current]) {
        if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [chatOpen]);

  const handleToggleCamera = useCallback(async () => {
    const client = liveMediaRef.current ?? (await ensureLiveMedia());
    if (!client.getSnapshot().connected && !client.getSnapshot().connecting) {
      client.invalidateTicket();
      sendRoom("request-livekit-ticket");
    }
    const videoOn = await client.toggleVideo();
    sendRoom("media-status", { audioOn: client.getSnapshot().audioOn, videoOn });
  }, [sendRoom, ensureLiveMedia]);

  const handleToggleMic = useCallback(async () => {
    const client = liveMediaRef.current ?? (await ensureLiveMedia());
    if (!client.getSnapshot().connected && !client.getSnapshot().connecting) {
      client.invalidateTicket();
      sendRoom("request-livekit-ticket");
    }
    const audioOn = await client.toggleAudio();
    sendRoom("media-status", { audioOn, videoOn: client.getSnapshot().videoOn });
  }, [sendRoom, ensureLiveMedia]);

  const copyInviteLink = useCallback(() => {
    const value = roomId ? `${location.origin}${appBasePath()}?room=${encodeURIComponent(roomId)}` : location.href;
    navigator.clipboard?.writeText(value).then(() => showToast(t("copied"), false)).catch(() => showToast(value, false));
  }, [roomId, showToast, t]);

  /** Sends `draft` as a chat message and returns whether it went out, so the caller can clear its input. */
  const handleChatSubmit = useCallback((event: FormEvent<HTMLFormElement>, draft: string): boolean => {
    event.preventDefault();
    const text = draft.trim().slice(0, 140);
    if (!text || !roomId) return false;
    if (!sendRoom("chat", { text })) return false;
    playCue("chatSend", mutedRef.current);
    return true;
  }, [roomId, sendRoom]);

  const showReformationRules = Boolean(game?.reformation || lobby?.reformation || soloReformation);

  return {
    activeBluffRef, activeChallengeRef, afkIds, assassinationImpactId, audioMenuRef, autoPassChallenge, bgmEnabled,
    bgmTheme, bgmVolume, cancelJoin, chatDrawerRef, chatLogRef, chatMessages, chatOpen, chronicleItems,
    confirmLeaveAndRestart, connectRoom, copyInviteLink, createBotDifficulty, createPublic, dealActive,
    fetchPublicRooms, firstSeat, game, gameMenuRef, gyroEnabled, gyroGranted, handleChatSubmit, handleGyroToggle,
    handleInspectRole, handleSetupSubmit, handleToggleCamera, handleToggleMic, inspectRole, isHost, isMyAction,
    isSpectator, isWinner, joinPending, joinRequests, lang, livekitEnabled, loadingPublicRooms, lobby, lobbyFirstId,
    matchDeltaRef, matchHistory, media, muted, myId, myTurn, name, needsMyInput, playAgainSolo, playerCount,
    playerStats, publicRooms, reduceMotion, replacementDraw, restartGame, roomCodeInput, roomHostId, roomId,
    rosterPlayers, roundNumber, runSoloStep, scores, screen, seatReactions, selectedAction, selectedTarget,
    sendReaction, sendRoom, setAssassinationImpactId, setAutoPassChallenge, setBgmOn, setBgmThemeState,
    setBgmVolumeState, setChatOpen, setCreateBotDifficulty, setCreatePublic, setDealActive, setFirstSeat,
    setGyroEnabled, setGyroGranted, setInspectRole, setLang, setLobbyFirstId, setMuted, setName, setPlayerCount,
    setPlayerStats, setReduceMotion, setReplacementDraw, setRoomCodeInput, setSelectedAction, setSelectedTarget,
    setSetupTab, setSfxVolumeState, setShowProfile, setShowReference, setShowRules, setShowShufflePreview,
    setShuffleSetting, setSoloBotDifficulty, setSoloFastBots, setSoloReformation, setToast, setTurnModalHidden,
    setUnopenedSlots, setupTab, sfxVolume, showProfile, showReference, showReformationRules, showRules,
    showShufflePreview, showToast, showTurnModal, shuffleChoice, shuffleSetting, soloBotDifficulty, soloFastBots,
    soloReformation, spectatorCount, t, toast, turnDeadline, turnModalHidden, unopenedSlots, unreadChat,
  };
}
