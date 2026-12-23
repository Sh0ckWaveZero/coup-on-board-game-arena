import { Suspense, createContext, lazy, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type RefObject } from "react";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Clock,
  Copy,
  Crown,
  Eye,
  FastForward,
  Globe,
  HelpCircle,
  Lock,
  MessageCircle,
  Music2,
  RefreshCw,
  Send,
  Smartphone,
  Sparkles,
  Volume2,
  VolumeX,
  X,
  Zap,
  ZapOff,
} from "lucide-react";
import {
  ACTIONS,
  ALL_ROLE_IDS,
  REFORMATION_ROLE_IDS,
  ROLE_IDS,
  ROLES,
  TEXT,
  answerChallenge,
  chooseInfluence,
  chooseExamineCard,
  chooseStartingFaction,
  completeExamine,
  completeExchange,
  createGame,
  formatLog,
  localizeError,
  respondBlock,
  respondChallenge,
  respondEmbezzle,
  submitAction,
  viewGameForPlayer,
  type ActionId,
  type BotDifficulty,
  type ExchangeSelection,
  type GameState,
  type GameView,
  type Lang,
  type RoleId,
} from "../shared/engine";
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
} from "../shared/bot";
import { blockHeldOnTransition } from "./cues";
import { playCue, setBgmEnabled, setBgmTheme, setBgmVolume, setSfxVolume, type BgmTheme, type CueKind } from "./audio";
import type { ThreeFxEngine, ScreenPoint } from "./fx3d";
import type { LiveKitMedia, MediaSnapshot } from "./live-media";
import { CardInspectModal } from "./components/CardInspectModal";
import { CardTrackerBar } from "./components/CardTrackerBar";
import { Coin3D } from "./components/Coin3D";
import { DealOverlay } from "./components/DealOverlay";
import { MediaStrip, type MediaPlayerInfo } from "./components/MediaStrip";
import { ModalDialog } from "./components/ModalDialog";
import { ProfileModal } from "./components/ProfileModal";
import { CardBack, FactionCard, holoPointerLeave, holoPointerMove, RoleCard, RoleInsignia, TreasuryReserveCard } from "./components/RoleCard";
import { RoleCarousel } from "./components/RoleCarousel";
import { GalleryGuide, RulesModal } from "./components/RulesModal";
import { SeatWaitBadge, TurnTimerBadge } from "./components/TurnCountdown";
import { TurnModal } from "./components/TurnModal";
import { createEmptyRoleClaims, loadPlayerStats, recordFinishedMatch, resetPlayerStats, type MatchDelta, type PlayerStats } from "./stats";
import { computeReconnectDelayMs } from "./reconnect";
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
} from "./gyro";
import { roleColor } from "./theme";

const LazyMatchSummary = lazy(() => import("./components/MatchSummary").then((m) => ({ default: m.MatchSummary })));

type AppViewModel = ReturnType<typeof useAppViewModel>;
const AppViewContext = createContext<AppViewModel | null>(null);

function useAppView() {
  const view = useContext(AppViewContext);
  if (!view) throw new Error("App view must be rendered inside AppViewContext");
  return view;
}

const BOT_NAMES = ["Morrow", "Vela", "Rook", "Sable", "Orrin", "Nyx", "Corvin", "Iris", "Vale"];
const LOCAL_ID = "you";

type ScreenMode = "setup" | "lobby" | "game";
type SetupTab = "solo" | "create" | "join";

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

const REACTION_EMOJIS = ["🤔", "😂", "😱", "🔥", "👏", "💀"] as const;

function classifyLog(rawLine: string): { kind: string; tag: string } {
  if (/wins the court/i.test(rawLine)) return { kind: "win", tag: "★" };
  if (/reveals the|must choose an influence|declines proof|shows .* and has no Duke/i.test(rawLine)) return { kind: "reveal", tag: "✕" };
  if (/pays 7 coins to Coup|target is no longer/i.test(rawLine)) return { kind: "attack", tag: "⚡" };
  if (/challenges /i.test(rawLine)) return { kind: "challenge", tag: "!" };
  if (/block/i.test(rawLine)) return { kind: "block", tag: "◈" };
  if (/steals /i.test(rawLine)) return { kind: "steal", tag: "⇄" };
  if (/takes \d+ coin|receives \d+ coin/i.test(rawLine)) return { kind: "coin", tag: "+" };
  if (/declares |proves the |draws (?:one|two) cards?|exchanges? |keeps their|converts |embezzles |shows one card|forces .*swap|asks .*show|concedes the Embezzle challenge|may concede the Embezzle challenge/i.test(rawLine)) return { kind: "claim", tag: "✦" };
  if (/passes\.|allows the action\./i.test(rawLine)) return { kind: "quiet", tag: "·" };
  return { kind: "info", tag: "•" };
}

function renderLogTokens(rawLine: string, lang: Lang, playerNames: string[]) {
  const text = formatLog(rawLine, lang);
  const roleMap = new Map(ALL_ROLE_IDS.map((id) => [ROLES[id].name, roleColor(id)]));
  const sortedNames = [...new Set(playerNames.filter(Boolean))].sort((a, b) => b.length - a.length);
  const nameSet = new Set(sortedNames);
  const parts: React.ReactNode[] = [];
  const escapedNames = sortedNames.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const rolePattern = ALL_ROLE_IDS.map((id) => ROLES[id].name).join("|");
  const tokenRegex = new RegExp(
    `(\\d+\\s*(?:เหรียญ|coins?)|\\b(?:${rolePattern})\\b${escapedNames.length ? `|${escapedNames.join("|")}` : ""})`,
    "gi",
  );
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) parts.push(text.slice(lastIndex, match.index));
    const token = match[0];
    const roleColor = roleMap.get(token);
    if (roleColor) {
      parts.push(<span key={key++} className="log-role" style={{ "--role-color": roleColor } as CSSProperties}>{token}</span>);
    } else if (/^\d+\s*(?:เหรียญ|coins?)$/i.test(token)) {
      parts.push(<span key={key++} className="log-coin">{token}</span>);
    } else if (nameSet.has(token)) {
      parts.push(<strong key={key++} className="log-player">{token}</strong>);
    } else {
      parts.push(token);
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return parts;
}

function appBasePath(): string {
  const path = location.pathname || "/";
  return path.endsWith("/") ? path : path.replace(/\/[^/]*$/, "/");
}

function centerOf(el: Element | null): ScreenPoint | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (!r.width && !r.height) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join("").toUpperCase() || "?";
}

function storedVolume(key: string, fallback: number): number {
  const stored = localStorage.getItem(key);
  if (stored === null) return fallback;
  const value = Number(stored);
  return Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : fallback;
}

function gyroToggleLabel(lang: Lang, gyroGranted: boolean, gyroEnabled: boolean): string {
  if (!gyroGranted && needsGyroPermission()) {
    return lang === "th" ? "เปิด Gyroscope" : "Enable Gyro";
  }
  if (lang === "th") return `Gyroscope: ${gyroEnabled ? "เปิด" : "ปิด"}`;
  return `Gyroscope: ${gyroEnabled ? "ON" : "OFF"}`;
}

function chatButtonLabel(lang: Lang, count: number) {
  const badge = count > 99 ? "99+" : count;
  return lang === "th" ? `เปิดแชต · ยังไม่ได้อ่าน ${badge} ข้อความ` : `Open chat · ${badge} unread`;
}

function useAppViewModel() {
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem("court-lang") === "th" ? "th" : "en"));
  const [muted, setMuted] = useState<boolean>(() => localStorage.getItem("court-muted") !== "false");
  const [reduceMotion, setReduceMotion] = useState<boolean>(
    () => localStorage.getItem("court-reduce-motion") === "true",
  );
  const [sfxVolume, setSfxVolumeState] = useState(() => storedVolume("court-sfx-volume", 85));
  const [bgmVolume, setBgmVolumeState] = useState(() => storedVolume("court-bgm-volume", 45));
  const [bgmEnabled, setBgmOn] = useState(false);
  const [bgmTheme, setBgmThemeState] = useState<BgmTheme>(() =>
    localStorage.getItem("court-bgm-theme") === "space" ? "space" : "court",
  );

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
  const chatDrawerRef = useRef<HTMLElement | null>(null);
  const chatLogRef = useRef<HTMLDivElement | null>(null);
  const chatRoomRef = useRef("");
  const seenChatIdsRef = useRef<Set<string>>(new Set());
  const chatOpenRef = useRef(chatOpen);
  const lastPromptKeyRef = useRef<string>("");
  const langRef = useRef(lang);
  const mutedRef = useRef(muted);
  const reduceMotionRef = useRef(reduceMotion);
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
      showToast(lang === "th" ? "Gyroscope ต้องใช้งานผ่าน HTTPS" : "Gyroscope requires HTTPS.");
      return;
    }
    if (!gyroGranted && needsGyroPermission()) {
      const ok = await requestGyroPermission();
      setGyroGranted(ok);
      setGyroEnabled(ok);
      if (!ok) {
        showToast(lang === "th" ? "ไม่ได้รับสิทธิ์เข้าถึง Gyroscope" : "Gyroscope permission denied");
      }
    } else {
      setGyroEnabled((value) => !value);
    }
  }, [lang, gyroGranted, showToast]);

  // Lazy-load Three.js WebGL FX Overlay once a game screen is entered
  useEffect(() => {
    if (screen !== "game" || fxRef.current) return;
    let cancelled = false;
    void import("./fx3d")
      .then(({ ThreeFxEngine }) => {
        if (cancelled || fxRef.current) return;
        const fx = new ThreeFxEngine(document.body, reduceMotionRef.current);
        fxRef.current = fx;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [screen]);

  useEffect(() => {
    return () => {
      fxRef.current?.dispose();
      fxRef.current = null;
    };
  }, []);

  useEffect(() => {
    fxRef.current?.setReducedMotion(reduceMotion);
    document.body.classList.toggle("reduce-motion", reduceMotion);
    localStorage.setItem("court-reduce-motion", String(reduceMotion));
  }, [reduceMotion]);

  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem("court-lang", lang);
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
      liveMediaPromiseRef.current = import("./live-media")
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
    const names = game.players.map((p) => p.name);
    return game.log.slice(-12).reverse().map((line, i) => ({
      key: `${game.log.length - i}-${line}`,
      isLatest: i === 0,
      ...classifyLog(line),
      nodes: renderLogTokens(line, lang, names),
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
    const enteredExchange = game.phase === "exchange" && prev.phase !== "exchange";
    const assassinateLanded = game.phase === "loseInfluence" && prev.phase !== "loseInfluence" && game.loss?.reason === "assassinate";
    const newChallenge = (game.phase === "prove" || game.phase === "embezzleResponse") && prev.phase !== game.phase && game.currentChallenge ? game.currentChallenge : null;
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
    }
    if (enteredExchange) playCue("shuffle", mutedRef.current);
    if (assassinateLanded) {
      setAssassinationImpactId((id) => id + 1);
      playCue("assassinateHit", mutedRef.current);
    }
    if (newChallenge) playCue("challenge", mutedRef.current);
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
      const treasury = centerOf(document.querySelector("[data-treasury]")) || centerOf(document.querySelector(".table-board"));
      const reserve = centerOf(document.querySelector("[data-treasury-reserve]"));
      const handCoinPt = centerOf(document.querySelector(".hand-coins"));
      const seatPt = (id: string, sub?: string) => {
        const seat = document.querySelector(`[data-seat-player="${CSS.escape(id)}"]`);
        return centerOf(sub ? seat?.querySelector(sub) ?? seat ?? null : seat);
      };
      const pulseSeat = (id: string, cls: string) => {
        const seat = document.querySelector(`[data-seat-player="${CSS.escape(id)}"]`);
        if (!seat) return;
        seat.classList.remove("fx-hit", "fx-threat", "fx-assassination-hit", "fx-gain", "fx-shield", "fx-steal-hit", "fx-challenge-hit");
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
        if (pt) {
          fx.spawnShockwave(pt, 0xe95f55, 2.3);
          fx.spawnBurst(pt, 0xe95f55, 28, 170);
        }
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
          if (to) fx.spawnRoleAura(to, 0xe69c4c);
          pulseSeat(targetId, "fx-challenge-hit");
        }
      }

      if (newNonTargetClaim) {
        const pt = seatPt(newNonTargetClaim.actorId);
        if (pt) {
          const aura = newNonTargetClaim.action.id === "taxes" ? 0xa967d7 : newNonTargetClaim.action.id === "embezzle" ? 0xe69c4c : 0x76b874;
          fx.spawnRoleAura(pt, aura);
        }
      }

      if (enteredExchange && game.pending) {
        const pt = seatPt(game.pending.actorId);
        if (pt) fx.spawnRoleAura(pt, 0x76b874);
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
        shakeBoard(false);
      }

      if (newBlockerId) {
        const pt = seatPt(newBlockerId);
        if (pt) fx.spawnBlockShield(pt);
        pulseSeat(newBlockerId, "fx-shield");
      }

      if (justFinished && game.winnerId) {
        const winPt = seatPt(game.winnerId);
        fx.spawnVictory(winPt);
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

  // Solo bot turn scheduler
  useEffect(() => {
    window.clearTimeout(botTimerRef.current);
    if (screen !== "game" || roomId || dealActive || !engineRef.current || !game || game.phase === "finished") return;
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
      botTimerRef.current = window.setTimeout(() => runSoloStep(fn, eng.phase === "challenge" ? "challenge" : "tap"), delay);
    }
    return () => window.clearTimeout(botTimerRef.current);
  }, [screen, roomId, dealActive, game, runSoloStep, soloFastBots]);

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
      setScreen("lobby");
    } else {
      setLobby(null);
      setGame(null);
      latestGameRef.current = null;
      if (mode !== "spectate") setIsSpectator(false);
    }
    showToast(TEXT[langRef.current].connect, false);
    setJoinPending(null);
    setJoinRequests([]);
    // Local to this connection: a code joiner that drops while waiting has no seat to resume.
    let waitingByCode = false;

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

    socket.addEventListener("open", () => {
      if (socketRef.current !== socket) return;
      pingTimer = window.setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: "ping" }));
        }
      }, 25_000);
      pingTimerRef.current = pingTimer;
      const existingToken = args.sessionToken || sessionStorage.getItem("court-session-token");
      const existingRoom = args.roomId || sessionStorage.getItem("court-room-id");
      // A resume without a token still goes out so the server answers "expired" and the session is cleared.
      if (mode === "resume" || (mode !== "spectate" && existingToken && existingRoom && args.roomCode === existingRoom)) {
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
        setRoomId(null);
        setRoomHostId("");
        setLobby(null);
        setToast(null);
        setSetupTab("join");
        setScreen("setup");
      } else if (data.type === "lobby") {
        reconnectAttemptRef.current = 0;
        const lobbyMsg = data as unknown as LobbyData;
        setRoomId(lobbyMsg.roomId);
        setLobby(lobbyMsg);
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
      } else if (data.type === "kicked") {
        suppressReconnectRef.current = true;
        socket.close();
        socketRef.current = null;
        clearRoomSession();
        setRoomId(null);
        setRoomHostId("");
        setIsSpectator(false);
        setLobby(null);
        setGame(null);
        latestGameRef.current = null;
        setScreen("setup");
        showToast(langRef.current === "th" ? "หัวหน้าห้องนำคุณออกจากห้องแล้ว" : "You were removed from the room by the host.");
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
        setTurnDeadline(typeof data.turnDeadline === "number" ? data.turnDeadline : null);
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
        if (msg.includes("expired") && mode === "resume") {
          suppressReconnectRef.current = true;
          socket.close();
          socketRef.current = null;
          clearRoomSession();
          setRoomId(null);
          setLobby(null);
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

  const handleSetupSubmit = useCallback((event: FormEvent) => {
    event.preventDefault();
    const cleanName = name.trim().slice(0, 22);
    if (!cleanName) return showToast(t("namePlaceholder"));
    if (setupTab === "solo") {
      const defs = [{ id: LOCAL_ID, name: cleanName, isBot: false }];
      BOT_NAMES.slice(0, playerCount - 1).forEach((botName, i) => defs.push({ id: `bot-${i + 1}`, name: botName, isBot: true }));
      const starterIdx = firstSeat < 0 ? Math.floor(Math.random() * defs.length) : Math.min(firstSeat, defs.length - 1);
      const starter = defs[starterIdx] ?? defs[0];
      const eng = createGame(defs, starter.id, Math.random, { reformation: soloReformation, botDifficulty: soloBotDifficulty });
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
    playerCount,
    firstSeat,
    soloReformation,
    soloBotDifficulty,
    resetMatchTracking,
    syncSoloView,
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
      const msg = lang === "th"
        ? (roomId ? "ออกจากห้องและกลับหน้าหลักใช่ไหม?" : "จบเกมปัจจุบันและกลับหน้าหลักใช่ไหม?")
        : (roomId ? "Leave this room and return to the setup screen?" : "Leave the current match and return to setup?");
      if (!window.confirm(msg)) return;
    }
    restartGame();
  }, [screen, game?.phase, lang, roomId, restartGame, isSpectator]);

  // Close the chat drawer with Escape and close the audio dropdown on outside click / Escape.
  // Modals handle their own Escape (see ModalDialog), which also picks the top one of a stack.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (audioMenuRef.current?.open) {
        audioMenuRef.current.open = false;
        return;
      }
      if (chatOpen) setChatOpen(false);
    };
    const onPointerDown = (event: PointerEvent) => {
      const details = audioMenuRef.current;
      if (details?.open && event.target instanceof Node && !details.contains(event.target)) {
        details.open = false;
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

  const renderRoomUtilities = useCallback(() => (
    <section className="room-utilities" aria-label={lang === "th" ? "ประวัติแมตช์" : "Match history"}>
      <section className="room-card room-history">
        <div className="room-card__heading">
          <div><Clock size={16} /><h2>{lang === "th" ? "ประวัติแมตช์" : "Match history"}</h2></div>
          <span>{matchHistory.length}</span>
        </div>
        {matchHistory.length === 0 ? (
          <p className="room-history__empty">{lang === "th" ? "ผลการแข่งขันจะปรากฏที่นี่หลังจบรอบ" : "Completed rounds will appear here."}</p>
        ) : (
          <ol className="room-history__list">
            {matchHistory.slice(0, 8).map((match) => (
              <li key={`${match.round}-${match.ts}`}>
                <span className="room-history__round">{lang === "th" ? `รอบ ${match.round}` : `Round ${match.round}`}</span>
                <strong>{match.winnerName}</strong>
                <small>
                  {match.mode === "reformation" ? "Reformation" : "Classic"} · {match.players} {lang === "th" ? "คน" : "players"} · {match.turns} {lang === "th" ? "ตา" : "turns"} · {new Date(match.ts).toLocaleDateString(lang === "th" ? "th-TH" : "en-US")}
                </small>
              </li>
            ))}
          </ol>
        )}
      </section>
    </section>
  ), [lang, matchHistory]);

  const showReformationRules = Boolean(game?.reformation || lobby?.reformation || soloReformation);

  const renderHeader = useCallback(() => {
    const online = Boolean(roomId) || setupTab === "create" || setupTab === "join" || screen === "lobby";
    return (
      <header className="topbar">
        <button type="button" className="brand" data-no-tap onClick={confirmLeaveAndRestart}>
          <span className="brand__sigil"><Crown size={20} /></span>
          <span className="brand__word">COUP<span>COURT OF ASHES</span></span>
        </button>
        <div className="topbar__right">
          <span className="table-chip"><i className="live-dot" />{online ? t("online") : t("local")}</span>
          {roomId && (screen === "lobby" || screen === "game") && (
            <button
              type="button"
              className={`icon-button chat-topbar-btn${chatOpen ? " is-open" : ""}${unreadChat > 0 && !chatOpen ? " has-unread" : ""}`}
              aria-label={chatOpen ? (lang === "th" ? "ปิดแชต" : "Close chat") : chatButtonLabel(lang, unreadChat)}
              title={lang === "th" ? "แชตในห้อง" : "Room chat"}
              aria-expanded={chatOpen}
              onClick={() => {
                if (audioMenuRef.current) audioMenuRef.current.open = false;
                setChatOpen((open) => !open);
              }}
            >
              <MessageCircle size={18} />
              {!chatOpen && (
                <span className={`unread-badge${unreadChat > 0 ? " is-unread" : " is-zero"}`}>
                  {unreadChat > 99 ? "99+" : unreadChat}
                </span>
              )}
            </button>
          )}
          <button type="button" className="icon-button" onClick={() => setLang((l) => (l === "en" ? "th" : "en"))} aria-label={lang === "en" ? "TH · Switch to Thai" : "EN · เปลี่ยนเป็นภาษาอังกฤษ"} title={lang === "en" ? "เปลี่ยนเป็นภาษาไทย" : "Switch to English"}>
            {lang === "en" ? "TH" : "EN"}
          </button>
          <details ref={audioMenuRef} className="audio-settings">
            <summary className="icon-button" aria-label={lang === "th" ? "ตั้งค่าเสียง" : "Audio settings"} title={lang === "th" ? "ตั้งค่าเสียง" : "Audio settings"}>
              {muted && !bgmEnabled ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </summary>
            <div className="audio-settings__panel">
              <div className="audio-settings__row">
                <div className="audio-settings__label"><Volume2 size={15} /><span>{lang === "th" ? "เสียงเอฟเฟกต์" : "Sound effects"}</span></div>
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
                  {muted ? (lang === "th" ? "ปิด" : "Off") : (lang === "th" ? "เปิด" : "On")}
                </button>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                value={sfxVolume}
                aria-label={lang === "th" ? "ระดับเสียงเอฟเฟกต์" : "Sound effects volume"}
                onChange={(event) => setSfxVolumeState(Number(event.target.value))}
              />
              <div className="audio-settings__row">
                <div className="audio-settings__label"><Music2 size={15} /><span>{lang === "th" ? "เพลงบรรยากาศ" : "Ambient music"}</span></div>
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
                  {bgmEnabled ? (lang === "th" ? "เปิด" : "On") : (lang === "th" ? "ปิด" : "Off")}
                </button>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                value={bgmVolume}
                aria-label={lang === "th" ? "ระดับเพลงบรรยากาศ" : "Ambient music volume"}
                onChange={(event) => setBgmVolumeState(Number(event.target.value))}
              />
              <div className="audio-settings__themes" role="group" aria-label={lang === "th" ? "แนวเพลงบรรยากาศ" : "Ambient theme"}>
                <button
                  type="button"
                  className="audio-settings__toggle"
                  aria-pressed={bgmTheme === "court"}
                  onClick={() => setBgmThemeState("court")}
                >
                  {lang === "th" ? "ราชสำนัก" : "Royal Court"}
                </button>
                <button
                  type="button"
                  className="audio-settings__toggle"
                  aria-pressed={bgmTheme === "space"}
                  onClick={() => setBgmThemeState("space")}
                >
                  {lang === "th" ? "อวกาศ" : "Space"}
                </button>
              </div>
            </div>
          </details>
          <button
            type="button"
            className="icon-button"
            aria-pressed={!reduceMotion}
            onClick={() => {
              const next = !reduceMotion;
              setReduceMotion(next);
              showToast(
                next
                  ? (lang === "th" ? "ปิดเอฟเฟกต์และบทนำ (โหมดลดแอนิเมชัน)" : "FX & intro off (reduced motion)")
                  : (lang === "th" ? "เปิดเอฟเฟกต์และบทนำแล้ว" : "FX & intro enabled"),
                false,
              );
            }}
            aria-label={t("motion")}
            title={reduceMotion
              ? (lang === "th" ? "เอฟเฟกต์/บทนำ: ปิดอยู่ (คลิกเพื่อเปิด)" : "FX & intro: Off (click to enable)")
              : (lang === "th" ? "เอฟเฟกต์/บทนำ: เปิดอยู่ (คลิกเพื่อลดแอนิเมชัน)" : "FX & intro: On (click to reduce motion)")}
          >
            {reduceMotion ? <ZapOff size={18} /> : <Sparkles size={18} />}
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={() => setShowProfile(true)}
            aria-label={lang === "th" ? "สถิติผู้เล่น" : "Player stats"}
            title={lang === "th" ? "สถิติผู้เล่น" : "Player stats"}
          >
            <BarChart3 size={18} />
          </button>
          <button type="button" className="icon-button" onClick={() => setShowRules(true)} aria-label={t("rules")} title={t("rules")}>
            <HelpCircle size={18} />
          </button>
        </div>
      </header>
    );
  }, [roomId, setupTab, screen, chatOpen, unreadChat, setLang, lang, muted, bgmEnabled, sfxVolume, setMuted, setSfxVolumeState, setBgmOn, bgmVolume, setBgmVolumeState, bgmTheme, setBgmThemeState, reduceMotion, setReduceMotion, showToast, setShowProfile, setShowRules, t, audioMenuRef, confirmLeaveAndRestart]);

  return useMemo(
    () => ({ lang, setLang, muted, setMuted, reduceMotion, setReduceMotion, sfxVolume, setSfxVolumeState, bgmVolume, setBgmVolumeState, bgmEnabled, setBgmOn, bgmTheme, setBgmThemeState, screen, setScreen, setupTab, setSetupTab, playerCount, setPlayerCount, soloReformation, setSoloReformation, soloBotDifficulty, setSoloBotDifficulty, soloFastBots, setSoloFastBots, autoPassChallenge, setAutoPassChallenge, gyroEnabled, setGyroEnabled, gyroGranted, setGyroGranted, createPublic, setCreatePublic, createBotDifficulty, setCreateBotDifficulty, publicRooms, setPublicRooms, loadingPublicRooms, setLoadingPublicRooms, firstSeat, setFirstSeat, name, setName, roomCodeInput, setRoomCodeInput, roomId, setRoomId, myId, setMyId, isHost, setIsHost, isSpectator, setIsSpectator, spectatorCount, setSpectatorCount, roomHostId, setRoomHostId, livekitEnabled, setLivekitEnabled, lobby, setLobby, lobbyFirstId, setLobbyFirstId, chatMessages, setChatMessages, chatOpen, setChatOpen, unreadChat, setUnreadChat, matchHistory, setMatchHistory, playerStats, setPlayerStats, showProfile, setShowProfile, game, setGame, turnDeadline, setTurnDeadline, afkIds, setAfkIds, scores, setScores, roundNumber, setRoundNumber, seatReactions, setSeatReactions, selectedAction, setSelectedAction, selectedTarget, setSelectedTarget, turnModalHidden, setTurnModalHidden, dealActive, setDealActive, unopenedSlots, setUnopenedSlots, replacementDraw, setReplacementDraw, replacementQueue, setReplacementQueue, toast, setToast, inspectRole, setInspectRole, showRules, setShowRules, showReference, setShowReference, assassinationImpactId, setAssassinationImpactId, media, setMedia, engineRef, socketRef, pingTimerRef, disposeSocketRef, suppressReconnectRef, reconnectTimerRef, reconnectAttemptRef, botTimerRef, toastTimerRef, fxRef, liveMediaRef, liveMediaPromiseRef, prevGameRef, latestGameRef, audioMenuRef, chatDrawerRef, chatLogRef, chatRoomRef, seenChatIdsRef, chatOpenRef, lastPromptKeyRef, langRef, mutedRef, reduceMotionRef, myIdRef, isSpectatorRef, soloMatchIdRef, recordedMatchKeyRef, playerStatsRef, matchDeltaRef, activeBluffRef, activeChallengeRef, resetMatchTracking, t, showToast, handleInspectRole, handleGyroToggle, sendReaction, fetchPublicRooms, ensureLiveMedia, chronicleItems, saveSoloState, syncSoloView, runSoloStep, clearRoomSession, sendRoom, connectRoom, restartGame, joinPending, joinRequests, cancelJoin, handleSetupSubmit, isWinner, myTurn, humanResponder, isMyAction, isMyResponse, needsMyInput, promptKey, showTurnModal, confirmLeaveAndRestart, handleToggleCamera, handleToggleMic, copyInviteLink, handleChatSubmit, renderRoomUtilities, showReformationRules, renderHeader }),
    [
      lang,
      setLang,
      muted,
      setMuted,
      reduceMotion,
      setReduceMotion,
      sfxVolume,
      setSfxVolumeState,
      bgmVolume,
      setBgmVolumeState,
      bgmEnabled,
      setBgmOn,
      bgmTheme,
      setBgmThemeState,
      screen,
      setScreen,
      setupTab,
      setSetupTab,
      playerCount,
      setPlayerCount,
      soloReformation,
      setSoloReformation,
      soloBotDifficulty,
      setSoloBotDifficulty,
      soloFastBots,
      setSoloFastBots,
      autoPassChallenge,
      setAutoPassChallenge,
      gyroEnabled,
      setGyroEnabled,
      gyroGranted,
      setGyroGranted,
      createPublic,
      setCreatePublic,
      createBotDifficulty,
      setCreateBotDifficulty,
      publicRooms,
      setPublicRooms,
      loadingPublicRooms,
      setLoadingPublicRooms,
      firstSeat,
      setFirstSeat,
      name,
      setName,
      roomCodeInput,
      setRoomCodeInput,
      roomId,
      setRoomId,
      myId,
      setMyId,
      isHost,
      setIsHost,
      isSpectator,
      setIsSpectator,
      spectatorCount,
      setSpectatorCount,
      roomHostId,
      setRoomHostId,
      livekitEnabled,
      setLivekitEnabled,
      lobby,
      setLobby,
      lobbyFirstId,
      setLobbyFirstId,
      chatMessages,
      setChatMessages,
      chatOpen,
      setChatOpen,
      unreadChat,
      setUnreadChat,
      matchHistory,
      setMatchHistory,
      playerStats,
      setPlayerStats,
      showProfile,
      setShowProfile,
      game,
      setGame,
      turnDeadline,
      setTurnDeadline,
      afkIds,
      setAfkIds,
      scores,
      setScores,
      roundNumber,
      setRoundNumber,
      seatReactions,
      setSeatReactions,
      selectedAction,
      setSelectedAction,
      selectedTarget,
      setSelectedTarget,
      turnModalHidden,
      setTurnModalHidden,
      dealActive,
      setDealActive,
      unopenedSlots,
      setUnopenedSlots,
      replacementDraw,
      setReplacementDraw,
      replacementQueue,
      setReplacementQueue,
      toast,
      setToast,
      inspectRole,
      setInspectRole,
      showRules,
      setShowRules,
      showReference,
      setShowReference,
      assassinationImpactId,
      setAssassinationImpactId,
      media,
      setMedia,
      engineRef,
      socketRef,
      pingTimerRef,
      disposeSocketRef,
      suppressReconnectRef,
      reconnectTimerRef,
      reconnectAttemptRef,
      botTimerRef,
      toastTimerRef,
      fxRef,
      liveMediaRef,
      liveMediaPromiseRef,
      prevGameRef,
      latestGameRef,
      audioMenuRef,
      chatDrawerRef,
      chatLogRef,
      chatRoomRef,
      seenChatIdsRef,
      chatOpenRef,
      lastPromptKeyRef,
      langRef,
      mutedRef,
      reduceMotionRef,
      myIdRef,
      isSpectatorRef,
      soloMatchIdRef,
      recordedMatchKeyRef,
      playerStatsRef,
      matchDeltaRef,
      activeBluffRef,
      activeChallengeRef,
      resetMatchTracking,
      t,
      showToast,
      handleInspectRole,
      handleGyroToggle,
      sendReaction,
      fetchPublicRooms,
      ensureLiveMedia,
      chronicleItems,
      saveSoloState,
      syncSoloView,
      runSoloStep,
      clearRoomSession,
      sendRoom,
      connectRoom,
      restartGame,
      joinPending,
      joinRequests,
      cancelJoin,
      handleSetupSubmit,
      isWinner,
      myTurn,
      humanResponder,
      isMyAction,
      isMyResponse,
      needsMyInput,
      promptKey,
      showTurnModal,
      confirmLeaveAndRestart,
      handleToggleCamera,
      handleToggleMic,
      copyInviteLink,
      handleChatSubmit,
      renderRoomUtilities,
      showReformationRules,
      renderHeader
    ],
  );
}


export function App() {
  const appView = useAppViewModel();
  return (
    <AppViewContext.Provider value={appView}>
      <AppContent />
    </AppViewContext.Provider>
  );
}

function SetupGallery() {
  const { lang, soloReformation, reduceMotion, handleInspectRole } = useAppView();
  return (
    <section className="gallery-section" aria-label={lang === "th" ? "ไพ่ตัวละคร" : "Character cards"}>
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
  const { lang, soloReformation, setSoloReformation } = useAppView();
  const th = lang === "th";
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
    <div ref={barRef} className="menu-modes" role="group" aria-label={th ? "เลือกชุดไพ่" : "Card set"}>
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
  const th = lang === "th";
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

  return (
    <main id="main-content" tabIndex={-1} className={`page-shell menu-shell${leaving ? ` menu-leaving${useThreeFire ? " menu-leaving--3d" : ""}` : ""}`}>
      <section ref={coverRef} className="court-cover" aria-labelledby="cover-title">
        <img className="court-cover__backdrop" src="assets/court-cover.webp" alt="" aria-hidden="true" decoding="async" />
        <img ref={coverArtRef} className="court-cover__art" src="assets/court-cover.webp" alt="" width={1248} height={832} fetchPriority="high" />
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
          <h1 id="cover-title">{th ? "ราชสำนักแห่งเถ้าถ่าน" : "Court of Ashes"}</h1>
          <p>{t("subtitle")}</p>
          <button
            type="button"
            data-no-tap
            className="button button--primary menu-start"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              onStart({
                x: (r.left + r.width / 2) / Math.max(window.innerWidth, 1),
                y: 1 - (r.top + r.height / 2) / Math.max(window.innerHeight, 1),
              });
            }}
          >
            {th ? "เริ่มเล่นเกม" : "Start game"} <ArrowRight size={18} />
          </button>
          <div className="menu-actions">
            {!showRules && <GalleryGuide key={lang + soloReformation} lang={lang} expanded={soloReformation} />}
            <button type="button" className="text-button" onClick={() => setShowRules(true)}>{t("openRules")}</button>
            <a className="menu-scroll-link" href="#court-cards">{th ? "ดูไพ่ตัวละคร" : "View cards"} <span aria-hidden="true">↓</span></a>
          </div>
        </div>
      </section>
      <section id="court-cards" className="menu-collection" tabIndex={-1} aria-labelledby="collection-title">
        <h2 id="collection-title">{th ? "ไพ่แห่งราชสำนัก" : "Cards of the court"}</h2>
        <CardSetSwitch />
        <SetupGallery />
        <GyroToggle />
        <button
          type="button"
          data-no-tap
          className="button button--primary menu-start"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            onStart({
              x: (r.left + r.width / 2) / Math.max(window.innerWidth, 1),
              y: 1 - (r.top + r.height / 2) / Math.max(window.innerHeight, 1),
            });
          }}
        >
          {th ? "จัดโต๊ะ" : "Set up game"} <ArrowRight size={18} />
        </button>
      </section>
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

function SetupScreen() {
  const { screen, reduceMotion, muted } = useAppView();
  const [page, setPage] = useState<"menu" | "leaving" | "leaving-3d" | "setup">(() =>
    new URL(location.href).searchParams.has("room") ? "setup" : "menu",
  );
  const focusNext = useRef(false);
  const fireFnRef = useRef<typeof import("./fireTransition3d").runFireTransition | null>(null);
  const cancelFireRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (screen !== "setup" || page !== "menu" || reduceMotion) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let cancelled = false;
    let idleTimer: number | null = null;
    void import("./fireTransition3d")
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
  const { lang, setupTab, setSetupTab, playerCount, toast, setToast, setShowRules, t } = useAppView();
  return (
    <main id="main-content" className="page-shell setup-form-shell" tabIndex={-1}>
      <div className="setup-navigation">
        <button type="button" className="text-button" onClick={onBack}>← {lang === "th" ? "หน้าหลัก" : "Main menu"}</button>
        <button type="button" className="text-button" onClick={() => setShowRules(true)}>{t("openRules")}</button>
      </div>
      <section className="setup-panel">
        <div className="panel-kicker">
          <h1>{lang === "th" ? "จัดโต๊ะ" : "Gather the court"}</h1>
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
          {toast && <p className={toast.isError ? "inline-error" : "inline-notice"}>{toast.text}</p>}
        </section>
      </section>
    </main>
  );
}

function LobbyScreen() {
  const { lang, screen, name, roomId, myId, isHost, isSpectator, livekitEnabled, lobby, lobbyFirstId, setLobbyFirstId, game, toast, setShowRules, media, t, sendRoom, restartGame, handleToggleCamera, handleToggleMic, copyInviteLink, renderRoomUtilities } = useAppView();
  return (
    <>
      {screen === "lobby" && lobby && (
        <main id="main-content" className="page-shell lobby-shell" tabIndex={-1}>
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
                <p className="invite-link">{`${location.origin}${appBasePath()}?room=${encodeURIComponent(lobby.roomId)}`}</p>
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
                <span><Eye size={15} /> {lang === "th" ? "คุณกำลังรอชมในโหมดผู้ชม" : "You are watching this lobby in Spectator mode"}</span>
                {lobby.players.length < 10 && (
                  <button type="button" className="button button--primary" onClick={() => sendRoom("join-as-player")}>
                    {lang === "th" ? "เข้าร่วมเป็นผู้เล่น" : "Join as player"} <ArrowRight size={14} />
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
            {toast && <p className={toast.isError ? "inline-error" : "inline-notice"}>{toast.text}</p>}

            <LobbySeats />

            {isHost && lobby.players.length < 10 && (
              <div className="lobby-bot-bar">
                <button
                  type="button"
                  className="button button--quiet"
                  onClick={() => { sendRoom("add-bot"); }}
                >
                  + {lang === "th" ? "เพิ่มบอทเข้าห้อง" : "Add bot"} ({lobby.players.length}/10)
                </button>
              </div>
            )}

            <LobbyControls />
            {lobby.players.length < 2 && <p className="field-hint">{t("needPlayers")}</p>}
            {roomId && renderRoomUtilities()}
          </section>

          <footer className="page-footer">
            <span>{t("poweredBy")}</span>
            <button type="button" className="text-button" onClick={() => setShowRules(true)}>{t("openRules")}</button>
          </footer>
        </main>
      )}


    </>
  );
}

type ReplacementPhase = "draw" | "drawing" | "flip" | "revealing" | "revealed" | "done";

const REPLACEMENT_STEP_COPY: Record<Lang, Record<ReplacementPhase, string>> = {
  th: {
    draw: "กดสุ่มจั่วไพ่ใบใหม่จากกองกลาง",
    drawing: "ไพ่กำลังออกจากกอง…",
    flip: "แตะที่หลังไพ่เพื่อพลิกเปิดดู",
    revealing: "กำลังพลิกไพ่…",
    revealed: "ไพ่ใบใหม่ของคุณ",
    done: "ไพ่ใบใหม่ของคุณ",
  },
  en: {
    draw: "Draw your replacement card",
    drawing: "Drawing your replacement card…",
    flip: "Tap the card back to flip it open",
    revealing: "Turning over your card…",
    revealed: "Your new influence card",
    done: "Your new influence card",
  },
};

function useSystemReduceMotion() {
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

type ReplacementMutableValue<T> = { current: T };

function scheduleReplacementTimer(
  timerIdsRef: ReplacementMutableValue<number[]>,
  mountedRef: ReplacementMutableValue<boolean>,
  callback: () => void,
  delay: number,
) {
  let timerId = 0;
  timerId = window.setTimeout(() => {
    timerIdsRef.current = timerIdsRef.current.filter((id) => id !== timerId);
    if (mountedRef.current) callback();
  }, delay);
  timerIdsRef.current.push(timerId);
}

type ReplacementRitualActionContext = {
  slotIndex: number;
  muted: boolean;
  reduceMotion: boolean;
  setPhase: (phase: ReplacementPhase) => void;
  setRoleVisible: (visible: boolean) => void;
  onReveal: (slotIndex: number) => void;
  actionLockedRef: ReplacementMutableValue<boolean>;
  scheduleTimer: (callback: () => void, delay: number) => void;
};

function startReplacementDraw(context: ReplacementRitualActionContext) {
  if (context.actionLockedRef.current) return;
  context.actionLockedRef.current = true;
  playCue("shuffle", context.muted);
  if (context.reduceMotion) {
    context.setPhase("flip");
    context.actionLockedRef.current = false;
    return;
  }
  context.setPhase("drawing");
  context.scheduleTimer(() => {
    context.setPhase("flip");
    context.actionLockedRef.current = false;
  }, 440);
}

function startReplacementFlip(context: ReplacementRitualActionContext) {
  if (context.actionLockedRef.current) return;
  context.actionLockedRef.current = true;
  if (context.reduceMotion) {
    playCue("reveal", context.muted);
    context.onReveal(context.slotIndex);
    context.setRoleVisible(true);
    context.setPhase("done");
    return;
  }
  context.setPhase("revealing");
  context.scheduleTimer(() => {
    playCue("reveal", context.muted);
    context.onReveal(context.slotIndex);
    context.setRoleVisible(true);
    context.setPhase("revealed");
    context.scheduleTimer(() => context.setPhase("done"), 320);
  }, 560);
}

function getReplacementFocusTarget(
  phase: ReplacementPhase,
  refs: { heading: HTMLElement | null; control: HTMLElement | null; keep: HTMLElement | null },
) {
  if (phase === "draw" || phase === "flip") return refs.control;
  if (phase === "done") return refs.keep;
  return refs.heading;
}

function useReplacementRitual(draw: { slotIndex: number; role: RoleId }, muted: boolean, reduceMotion: boolean, onReveal: (slotIndex: number) => void) {
  const [phase, setPhase] = useState<ReplacementPhase>("draw");
  const [roleVisible, setRoleVisible] = useState(false);
  const systemReduceMotion = useSystemReduceMotion();
  const timerIdsRef = useRef<number[]>([]);
  const actionLockedRef = useRef(false);
  const mountedRef = useRef(false);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const controlRef = useRef<HTMLButtonElement | null>(null);
  const keepRef = useRef<HTMLButtonElement | null>(null);
  const effectiveReduceMotion = reduceMotion || systemReduceMotion;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      for (const timerId of timerIdsRef.current) window.clearTimeout(timerId);
      timerIdsRef.current = [];
      actionLockedRef.current = false;
    };
  }, []);

  useEffect(() => {
    getReplacementFocusTarget(phase, {
      heading: headingRef.current,
      control: controlRef.current,
      keep: keepRef.current,
    })?.focus({ preventScroll: true });
  }, [phase]);

  const scheduleTimer = (callback: () => void, delay: number) => {
    scheduleReplacementTimer(timerIdsRef, mountedRef, callback, delay);
  };
  const context = { slotIndex: draw.slotIndex, muted, reduceMotion: effectiveReduceMotion, setPhase, setRoleVisible, onReveal, actionLockedRef, scheduleTimer };

  return {
    phase,
    roleVisible,
    effectiveReduceMotion,
    headingRef,
    controlRef,
    keepRef,
    drawCard: () => startReplacementDraw(context),
    flipCard: () => startReplacementFlip(context),
  };
}

function ReplacementDrawStack({
  lang,
  phase,
  reduceMotion,
  buttonRef,
  onDraw,
}: {
  lang: Lang;
  phase: ReplacementPhase;
  reduceMotion: boolean;
  buttonRef: RefObject<HTMLButtonElement | null>;
  onDraw: () => void;
}) {
  return (
    <button
      type="button"
      ref={buttonRef}
      className={`deck-draw-stack holo-card${phase === "drawing" ? " is-drawing" : ""}`}
      disabled={phase === "drawing"}
      data-no-tap
      onPointerMove={(event) => holoPointerMove(event, reduceMotion)}
      onPointerLeave={holoPointerLeave}
      onClick={onDraw}
    >
      <span className="deck-draw-stack__shadow" aria-hidden="true" />
      <span className="deck-draw-stack__mid" aria-hidden="true" />
      <span className="deck-draw-stack__top">
        <span className="holo-sheen" aria-hidden="true" />
        <span className="holo-glare" aria-hidden="true" />
        <span className="replacement-gold-sweep" aria-hidden="true" />
        <span className="deck-back-card__crest"><Crown size={24} /></span>
        <strong>{lang === "th" ? "กดสุ่มจั่วไพ่" : "Draw card"}</strong>
        <small>{lang === "th" ? "สับไพ่เดิมกลับกองแล้วจั่วใหม่" : "Shuffled back into deck"}</small>
      </span>
    </button>
  );
}

function ReplacementFlipCard({
  lang,
  phase,
  reduceMotion,
  buttonRef,
  onFlip,
}: {
  lang: Lang;
  phase: ReplacementPhase;
  reduceMotion: boolean;
  buttonRef: RefObject<HTMLButtonElement | null>;
  onFlip: () => void;
}) {
  return (
    <button
      type="button"
      ref={buttonRef}
      className={`deck-back-card deck-back-card--modal holo-card replacement-card-back${phase === "revealing" ? " is-flipping" : ""}`}
      disabled={phase === "revealing"}
      aria-hidden={phase === "revealing" ? true : undefined}
      data-no-tap
      onPointerMove={(event) => holoPointerMove(event, reduceMotion)}
      onPointerLeave={holoPointerLeave}
      onClick={onFlip}
    >
      <span className="holo-sheen" aria-hidden="true" />
      <span className="holo-glare" aria-hidden="true" />
      <span className="replacement-gold-sweep" aria-hidden="true" />
      <span className="deck-back-card__crest"><Crown size={26} /></span>
      <span className="deck-back-card__label">{lang === "th" ? "แตะเพื่อพลิกดูไพ่" : "Tap to flip"}</span>
    </button>
  );
}

function ReplacementRoleFace({ role, lang, reduceMotion, isRevealing }: {
  role: RoleId;
  lang: Lang;
  reduceMotion: boolean;
  isRevealing: boolean;
}) {
  return (
    <div className={`deal-flip-face draw-ritual-modal__revealed replacement-card-front${isRevealing ? " is-revealing" : ""}`}>
      <RoleCard role={role} lang={lang} compact reduceMotion={reduceMotion} />
      <div className="deal-aura replacement-draw-aura" style={{ "--role-color": roleColor(role) } as CSSProperties} aria-hidden="true">
        <i>✦</i><i>✦</i><i>•</i><i>✦</i><i>•</i><i>✦</i>
      </div>
    </div>
  );
}

function ReplacementDrawStage({
  draw,
  lang,
  phase,
  roleVisible,
  reduceMotion,
  controlRef,
  onDraw,
  onFlip,
}: {
  draw: { role: RoleId };
  lang: Lang;
  phase: ReplacementPhase;
  roleVisible: boolean;
  reduceMotion: boolean;
  controlRef: RefObject<HTMLButtonElement | null>;
  onDraw: () => void;
  onFlip: () => void;
}) {
  const showDrawStack = phase === "draw" || phase === "drawing";
  const showFlipCard = phase === "flip" || phase === "revealing";
  const showRoleFace = roleVisible && (phase === "revealed" || phase === "done");

  return (
    <div className="draw-ritual-modal__stage">
      {showDrawStack && <ReplacementDrawStack lang={lang} phase={phase} reduceMotion={reduceMotion} buttonRef={controlRef} onDraw={onDraw} />}
      {showFlipCard && <ReplacementFlipCard lang={lang} phase={phase} reduceMotion={reduceMotion} buttonRef={controlRef} onFlip={onFlip} />}
      {showRoleFace && <ReplacementRoleFace role={draw.role} lang={lang} reduceMotion={reduceMotion} isRevealing={phase === "revealed"} />}
    </div>
  );
}

function ReplacementDrawModal({
  draw,
  lang,
  muted,
  reduceMotion,
  onReveal,
  onKeep,
}: {
  draw: { id: number; slotIndex: number; role: RoleId };
  lang: Lang;
  muted: boolean;
  reduceMotion: boolean;
  onReveal: (slotIndex: number) => void;
  onKeep: () => void;
}) {
  const {
    phase,
    roleVisible,
    effectiveReduceMotion,
    headingRef,
    controlRef,
    keepRef,
    drawCard,
    flipCard,
  } = useReplacementRitual(draw, muted, reduceMotion, onReveal);

  return (
    <ModalDialog className={`turn-modal draw-ritual-modal is-entering${effectiveReduceMotion ? " reduce-motion" : ""}`} labelledBy="draw-ritual-modal-title" layer="top">
      <div className="draw-ritual-modal__head">
        <span id="draw-ritual-modal-title" className="eyebrow">
          {lang === "th" ? "ไพ่ทดแทน · จั่วใบใหม่" : "REPLACEMENT CARD · DRAW NEW CARD"}
        </span>
        <h3 ref={headingRef} tabIndex={-1} aria-live="polite" aria-atomic="true">
          {REPLACEMENT_STEP_COPY[lang][phase]}
        </h3>
      </div>

      <ReplacementDrawStage
        draw={draw}
        lang={lang}
        phase={phase}
        roleVisible={roleVisible}
        reduceMotion={effectiveReduceMotion}
        controlRef={controlRef}
        onDraw={drawCard}
        onFlip={flipCard}
      />

      {phase === "done" && (
        <button type="button" ref={keepRef} className="button button--primary" onClick={onKeep}>
          {lang === "th" ? "เก็บไพ่เข้ามือ" : "Keep in hand"} <ArrowRight size={16} />
        </button>
      )}
    </ModalDialog>
  );
}

function GameScreen() {
  const { lang, muted, reduceMotion, screen, soloFastBots, setSoloFastBots, autoPassChallenge, setAutoPassChallenge, name, roomId, myId, isHost, isSpectator, spectatorCount, livekitEnabled, lobby, lobbyFirstId, game, turnDeadline, afkIds, scores, roundNumber, seatReactions, setSeatReactions, selectedAction, setSelectedAction, selectedTarget, setSelectedTarget, setTurnModalHidden, dealActive, setDealActive, unopenedSlots, setUnopenedSlots, replacementDraw, setReplacementDraw, toast, setShowRules, setShowReference, media, matchDeltaRef, activeBluffRef, activeChallengeRef, t, handleInspectRole, chronicleItems, runSoloStep, sendRoom, restartGame, isWinner, myTurn, isMyAction, needsMyInput, showTurnModal, confirmLeaveAndRestart, handleToggleCamera, handleToggleMic, copyInviteLink, renderRoomUtilities } = useAppView();
  return (
    <>
      {screen === "game" && game && (() => {
        const actor = game.players.find((p) => p.id === game.currentPlayerId);
        const hand = game.players.find((p) => p.id === myId);
        const handCoins = hand?.coins ?? 0;
        const winnerPlayer = isWinner ? game.players.find((p) => p.id === game.winnerId) : null;
        const iWon = isWinner && game.winnerId === myId;
        const endHeading = iWon ? t("endTitle") : (lang === "th" ? "จบเกม" : "Game over");
        const waitingPlayerId = !isWinner
          ? (game.phase === "action" ? game.currentPlayerId : game.currentResponderId)
          : null;
        const waitingPlayer = waitingPlayerId ? game.players.find((p) => p.id === waitingPlayerId) : null;
        const waitingPhaseLabel =
          game.phase === "chooseFaction"
            ? (lang === "th" ? "กำลังเลือกฝ่าย" : "Choosing allegiance")
            : game.phase === "action"
            ? (lang === "th" ? "รอเลือกท่า" : "Choosing action")
            : game.phase === "challenge"
              ? (lang === "th" ? "รอตัดสินใจ" : "Responding")
              : game.phase === "block"
                ? (lang === "th" ? "รอบล็อก / ผ่าน" : "Blocking")
                : game.phase === "prove"
                  ? (lang === "th" ? "รอพิสูจน์ไพ่" : "Proving claim")
                  : game.phase === "loseInfluence"
                    ? (lang === "th" ? "รอเลือกทิ้งไพ่" : "Choosing loss")
                    : game.phase === "examineSelect"
                      ? (lang === "th" ? "รอเลือกไพ่ให้ดู" : "Choosing a card to show")
                      : game.phase === "examine"
                        ? (lang === "th" ? "รอตัดสินใจตรวจไพ่" : "Deciding the examination")
                        : game.phase === "embezzleResponse"
                          ? (lang === "th" ? "รอตอบคำท้า Embezzle" : "Answering Embezzle challenge")
                        : (lang === "th" ? "รอสลับไพ่" : "Exchanging");
        const tableTurnText = isWinner
          ? `${winnerPlayer?.name ?? ""} ${t("winner")}`.trim()
          : waitingPlayer && game.phase !== "action"
            ? `${waitingPlayer.name} · ${waitingPhaseLabel}`
            : `${actor?.name ?? ""} · ${myTurn ? t("yourTurn") : t("activeTurn")}`;
        const nextPlayer = !isWinner && game.nextPlayerId !== game.currentPlayerId && game.nextPlayerId !== waitingPlayerId
          ? game.players.find((p) => p.id === game.nextPlayerId)
          : undefined;
        const tableTurnTextWithNext = nextPlayer
          ? `${tableTurnText} · ${t("nextTurn")}: ${nextPlayer.id === myId ? t("you") : nextPlayer.name}`
          : tableTurnText;
        const waitText = waitingPlayer
          ? (lang === "th" ? `รอ ${waitingPlayer.name} (${waitingPhaseLabel})…` : `Waiting for ${waitingPlayer.name} (${waitingPhaseLabel})…`)
          : t("waiting");
        const activeActionObj = handCoins >= 10 ? ACTIONS.find((a) => a.id === "coup")! : ACTIONS.find((a) => a.id === selectedAction) ?? ACTIONS[0];
        const activeActionTargetsRival = activeActionObj.kind.includes("target");
        const activeFactionCount = new Set(game.players.filter((p) => p.alive && p.faction).map((p) => p.faction)).size;
        const playerNames = game.players.map((p) => p.name);
        const afkIdSet = new Set(afkIds);
        const unopenedSlotSet = new Set(unopenedSlots);
        const liveMoveText = (() => {
          if (isWinner) return `${winnerPlayer?.name ?? ""} ${t("winner")}`.trim();
          const p = game.pending;
          if (!p) {
            return game.log[0] ? formatLog(game.log[0], lang) : tableTurnText;
          }
          const actObj = ACTIONS.find((a) => a.id === p.action.id);
          const actName = actObj ? (lang === "th" ? actObj.nameTh : actObj.name) : p.action.id;
          const pActor = game.players.find((pl) => pl.id === p.actorId)?.name ?? "";
          const pTarget = p.action.targetId ? (game.players.find((pl) => pl.id === p.action.targetId)?.name ?? "") : "";
          const pBlocker = p.blockerId ? (game.players.find((pl) => pl.id === p.blockerId)?.name ?? "") : "";
          if (p.blockerId && p.blockRole) {
            return lang === "th"
              ? `${pBlocker} บล็อกด้วย ${ROLES[p.blockRole].name} (กัน ${actName} ของ ${pActor})`
              : `${pBlocker} blocks ${pActor}'s ${actName} with ${ROLES[p.blockRole].name}`;
          }
          return lang === "th"
            ? `${pActor} ${p.role ? `อ้าง ${ROLES[p.role].name} · ` : ""}${actName}${pTarget ? ` → ${pTarget}` : ""}`
            : `${pActor} ${p.role ? `claims ${ROLES[p.role].name} · ` : ""}${actName}${pTarget ? ` → ${pTarget}` : ""}`;
        })();

        return (
          <main id="main-content" className={`page-shell game-shell${!isWinner ? " game-shell--mobile-hud" : ""}`} tabIndex={-1}>
            <GameTopline game={game} endHeading={endHeading} />
            <GameToast />
            <GameSpectatorBanner />
            <GameWinnerBanner game={game} winnerPlayer={winnerPlayer} iWon={iWon} endHeading={endHeading} />
            <GameAfkBanner />

            <div className="game-layout game-layout--single">
              <section className="main-column">
                {roomId && !isSpectator && (
                  <MediaStrip
                    players={game.players}
                    myId={myId}
                    lang={lang}
                    livekitEnabled={livekitEnabled}
                    media={media}
                    onToggleCamera={() => void handleToggleCamera()}
                    onToggleMic={() => void handleToggleMic()}
                  />
                )}

                <GameTable
                  game={game}
                  hand={hand}
                  waitingPlayerId={waitingPlayerId}
                  waitingPhaseLabel={waitingPhaseLabel}
                  afkIdSet={afkIdSet}
                  activeFactionCount={activeFactionCount}
                  activeActionObj={activeActionObj}
                  activeActionTargetsRival={activeActionTargetsRival}
                  tableTurnText={tableTurnTextWithNext}
                  liveMoveText={liveMoveText}
                />

                <GameDock game={game} hand={hand} handCoins={handCoins} waitText={waitText} unopenedSlotSet={unopenedSlotSet} waitingPhaseLabel={waitingPhaseLabel} />
              </section>
            </div>

            {roomId && renderRoomUtilities()}

            {showTurnModal && (
              <TurnModal
                game={game}
                viewerId={myId}
                lang={lang}
                reduceMotion={reduceMotion}
                selectedAction={selectedAction}
                selectedTarget={selectedTarget}
                onSelectAction={(id) => { setSelectedAction(id); setSelectedTarget(""); }}
                onSelectTarget={(id) => { setSelectedTarget(id); }}
                onDeclare={(actionId, targetId) => {
                  const actDef = ACTIONS.find((a) => a.id === actionId);
                  if (actionId === "coup") matchDeltaRef.current.coupsLaunched += 1;
                  const declaredRole: RoleId | undefined =
                    actionId === "exchange" && game.reformation ? "inquisitor" : actDef?.role;
                  if (declaredRole) {
                    matchDeltaRef.current.roleClaims[declaredRole] = (matchDeltaRef.current.roleClaims[declaredRole] ?? 0) + 1;
                    const holdsRole = Boolean(hand?.influence.some((c) => !c.faceUp && c.role === declaredRole));
                    if (!holdsRole) {
                      matchDeltaRef.current.bluffsAttempted += 1;
                      activeBluffRef.current = true;
                    }
                  }
                  setSelectedTarget("");
                  if (roomId) sendRoom("action", { action: { id: actionId, targetId } });
                  else runSoloStep((g) => submitAction(g, LOCAL_ID, { id: actionId, targetId }), null);
                }}
                onBlock={(choice, role) => {
                  if (choice === "block" && role) {
                    matchDeltaRef.current.blocksMade += 1;
                    matchDeltaRef.current.roleClaims[role] = (matchDeltaRef.current.roleClaims[role] ?? 0) + 1;
                    const holdsRole = Boolean(hand?.influence.some((c) => !c.faceUp && c.role === role));
                    if (!holdsRole) {
                      matchDeltaRef.current.bluffsAttempted += 1;
                      activeBluffRef.current = true;
                    }
                  }
                  if (roomId) sendRoom("block", { choice, role: role ?? null });
                  else runSoloStep((g) => respondBlock(g, LOCAL_ID, choice, role ?? null), null);
                }}
                onChallenge={(decision) => {
                  if (decision === "challenge") {
                    matchDeltaRef.current.challengesMade += 1;
                    activeChallengeRef.current = true;
                  }
                  if (roomId) sendRoom("challenge", { decision });
                  else runSoloStep((g) => respondChallenge(g, LOCAL_ID, decision), decision === "challenge" ? "challenge" : null);
                }}
                onChooseFaction={(faction) => {
                  if (roomId) sendRoom("choose-faction", { faction });
                  else runSoloStep((g) => chooseStartingFaction(g, LOCAL_ID, faction), null);
                }}
                onEmbezzleResponse={(decision) => {
                  if (roomId) sendRoom("embezzle-response", { decision });
                  else runSoloStep((g) => respondEmbezzle(g, LOCAL_ID, decision), decision === "show" ? "reveal" : null);
                }}
                onProve={(decision, slotIndex) => {
                  if (roomId) sendRoom("prove", { decision, slotIndex: slotIndex ?? null });
                  else runSoloStep((g) => answerChallenge(g, LOCAL_ID, decision, slotIndex ?? null), "reveal");
                }}
                onLoseInfluence={(slotIndex) => {
                  if (roomId) sendRoom("lose", { slotIndex });
                  else runSoloStep((g) => chooseInfluence(g, LOCAL_ID, slotIndex), "reveal");
                }}
                onExchange={(selection: ExchangeSelection | null) => {
                  if (roomId) sendRoom("exchange", { selection });
                  else runSoloStep((g) => completeExchange(g, LOCAL_ID, selection), null);
                }}
                onExamineSelect={(slotIndex) => {
                  if (roomId) sendRoom("examine-select", { slotIndex });
                  else runSoloStep((g) => chooseExamineCard(g, LOCAL_ID, slotIndex), "reveal");
                }}
                onExamine={(decision) => {
                  if (roomId) sendRoom("examine", { decision });
                  else runSoloStep((g) => completeExamine(g, LOCAL_ID, decision), null);
                }}
                onMinimize={() => setTurnModalHidden(true)}
                onInspectRole={(role) => handleInspectRole(role)}
                turnDeadline={roomId && !isWinner ? turnDeadline : null}
                muted={muted}
              />
            )}

            {replacementDraw && !dealActive && !isWinner && (
              <ReplacementDrawModal
                key={replacementDraw.id}
                draw={replacementDraw}
                lang={lang}
                muted={muted}
                reduceMotion={reduceMotion}
                onReveal={(slotIndex) => setUnopenedSlots((cur) => cur.filter((i) => i !== slotIndex))}
                onKeep={() => setReplacementDraw(null)}
              />
            )}

            {dealActive && (
              <ModalDialog className="deal-dialog" label={lang === "th" ? "แจกไพ่อิทธิพล" : "Deal influence cards"}>
                <DealOverlay
                  game={game}
                  viewerId={myId}
                  lang={lang}
                  muted={muted}
                  reduceMotion={reduceMotion}
                  onDone={() => setDealActive(false)}
                />
              </ModalDialog>
            )}

            <footer className="page-footer">
              <span>COUP · COURT OF ASHES</span>
              <span>{t("poweredBy")}</span>
              <button type="button" className="text-button" onClick={() => setShowRules(true)}>{t("openRules")}</button>
            </footer>
          </main>
        );
      })()}


    </>
  );
}

function AppContent() {
  const { lang, reduceMotion, screen, soloReformation, gyroEnabled, setGyroEnabled, gyroGranted, setGyroGranted, name, roomId, myId, isSpectator, roomHostId, lobby, chatMessages, chatOpen, setChatOpen, playerStats, setPlayerStats, showProfile, setShowProfile, game, inspectRole, setInspectRole, showRules, setShowRules, showReference, setShowReference, assassinationImpactId, setAssassinationImpactId, chatDrawerRef, chatLogRef, t, showReformationRules, renderHeader } = useAppView();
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
      {renderHeader()}

      <SetupScreen />      <LobbyScreen />      <GameScreen />      <AppDialogs />      <JoinApprovals />
      <ChatDrawer />
    </>
  );
}


function SetupForm() {
  const { lang, setupTab, createPublic, name, setName, t, handleSetupSubmit } = useAppView();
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

                <SetupModeFields />

                <button className="button button--primary" type="submit">
                  {setupTab === "join"
                    ? t("joinRoom")
                    : setupTab === "create"
                      ? (createPublic ? (lang === "th" ? "สร้างห้องสาธารณะ" : "Create public room") : t("createRoom"))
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


function SetupModeFields() {
  const { lang, setupTab, playerCount, setPlayerCount, soloReformation, setSoloReformation, soloBotDifficulty, setSoloBotDifficulty, soloFastBots, setSoloFastBots, createPublic, setCreatePublic, createBotDifficulty, setCreateBotDifficulty, publicRooms, loadingPublicRooms, firstSeat, setFirstSeat, name, roomCodeInput, setRoomCodeInput, roomId, spectatorCount, lobby, game, t, showToast, fetchPublicRooms, connectRoom } = useAppView();
  return (
<div className="mode-fields">
                  <SoloModeFields />

                  <CreateModeFields />

                  <JoinModeFields />
                </div>
  );
}


function GyroToggle() {
  const { lang, reduceMotion, gyroEnabled, gyroGranted, handleGyroToggle } = useAppView();
  if (reduceMotion || !isGyroSupported()) return null;
  return (
    <button
      type="button"
      className={`gyro-pill${gyroEnabled && gyroGranted ? " is-active" : ""}`}
      aria-pressed={gyroEnabled && gyroGranted}
      onClick={() => void handleGyroToggle()}
    >
      <Smartphone size={13} />
      {gyroToggleLabel(lang, gyroGranted, gyroEnabled)}
    </button>
  );
}


function LobbySeats() {
  const view = useAppView();
  const { lang, isHost, sendRoom, t } = view;
  const lobby = view.lobby;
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
                    title={lang === "th" ? "โอนหัวหน้าห้อง" : "Make host"}
                    onClick={() => sendRoom("transfer-host", { targetId: player.id })}
                  >
                    <Crown size={13} />
                  </button>
                )}
                <button
                  type="button"
                  className="lobby-seat__btn is-danger"
                  title={lang === "th" ? "นำออกจากห้อง" : "Remove"}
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
  const view = useAppView();
  const { lang, lobbyFirstId, setLobbyFirstId, isHost, sendRoom, t, isSpectator } = view;
  const lobby = view.lobby;
  if (!lobby) return null;
  return (
    <div className="lobby-controls">
      <div className="field-group">
        <span className="field-label">{t("chooseFirst")}</span>
        <div className="choice-pills" role="group">
          <button
            type="button"
            className={`choice-pill${lobbyFirstId === "random" ? " is-selected" : ""}`}
            disabled={!isHost}
            onClick={() => setLobbyFirstId("random")}
          >
            {lang === "th" ? "สุ่ม" : "Random"}
          </button>
          {lobby.players.map((player) => (
            <button
              key={player.id}
              type="button"
              className={`choice-pill${player.id === lobbyFirstId ? " is-selected" : ""}`}
              disabled={!isHost}
              onClick={() => setLobbyFirstId(player.id)}
            >
              {player.name}
            </button>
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
          })}
        >
          {t("hostStart")} <ArrowRight size={16} />
        </button>
      ) : (
        <p className="waiting-note"><i className="live-dot" />{isSpectator ? (lang === "th" ? "รอหัวหน้าห้องเริ่มเกม…" : "Waiting for host to start…") : t("waitingPlayers")}</p>
      )}
    </div>
  );
}

function LobbyRuleSettings() {
  const view = useAppView();
  const { lang, isHost, sendRoom } = view;
  const lobby = view.lobby;
  if (!lobby) return null;
  return (
    <div className="field-group">
      <span className="field-label">{lang === "th" ? "โหมดภาคเสริม" : "Expansion mode"}</span>
      <div className="choice-pills" role="group" aria-label={lang === "th" ? "เลือกโหมดเกม" : "Choose game mode"}>
        {[false, true].map((enabled) => (
          <button
            key={String(enabled)}
            type="button"
            className={`choice-pill${Boolean(lobby.reformation) === enabled ? " is-selected" : ""}`}
            aria-pressed={Boolean(lobby.reformation) === enabled}
            disabled={!isHost}
            onClick={() => sendRoom("room-settings", { reformation: enabled })}
          >
            {enabled ? "Reformation" : "Classic"}
          </button>
        ))}
      </div>
      <p className="field-hint">
        {lobby.reformation
          ? (lang === "th" ? "เปิดใช้การแบ่งฝ่าย Inquisitor และคลังกลาง" : "Factions, the Inquisitor, and the Treasury Reserve are enabled")
          : (lang === "th" ? "ใช้กติกา Coup พื้นฐาน" : "Use the base Coup rules")}
      </p>
    </div>
  );
}

function LobbyTimerSettings() {
  const view = useAppView();
  const { lang, isHost, sendRoom } = view;
  const lobby = view.lobby;
  if (!lobby) return null;
  return (
    <div className="field-group">
      <span className="field-label">{lang === "th" ? "เวลาต่อตา (AFK)" : "Turn timer (AFK)"}</span>
      <div className="choice-pills" role="group">
        {[15, 25, 45, 60, 0].map((seconds) => {
          const currentSeconds = lobby.turnTimeoutSec ?? 45;
          return (
            <button
              key={seconds}
              type="button"
              className={`choice-pill${currentSeconds === seconds ? " is-selected" : ""}`}
              disabled={!isHost}
              onClick={() => sendRoom("room-settings", { turnTimeoutSec: seconds })}
            >
              {seconds === 0 ? (lang === "th" ? "ไม่จำกัด" : "Off") : `${seconds}${lang === "th" ? " วิ" : "s"}`}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function LobbyVisibilitySettings() {
  const view = useAppView();
  const { lang, isHost, sendRoom } = view;
  const lobby = view.lobby;
  if (!lobby) return null;
  return (
    <div className="field-group">
      <span className="field-label">{lang === "th" ? "ห้องสาธารณะ · บอท" : "Visibility & Bot AI"}</span>
      <div className="choice-pills" role="group">
        <button type="button" className={`choice-pill${!lobby.isPublic ? " is-selected" : ""}`} disabled={!isHost} onClick={() => sendRoom("room-settings", { isPublic: false })}>
          <Lock size={12} /> {lang === "th" ? "ส่วนตัว" : "Private"}
        </button>
        <button type="button" className={`choice-pill${lobby.isPublic ? " is-selected" : ""}`} disabled={!isHost} onClick={() => sendRoom("room-settings", { isPublic: true })}>
          <Globe size={12} /> {lang === "th" ? "สาธารณะ" : "Public"}
        </button>
        <button type="button" className={`choice-pill${(lobby.botDifficulty ?? "normal") === "normal" ? " is-selected" : ""}`} disabled={!isHost} onClick={() => sendRoom("room-settings", { botDifficulty: "normal" })}>
          {lang === "th" ? "บอทปกติ" : "Std AI"}
        </button>
        <button type="button" className={`choice-pill${lobby.botDifficulty === "hard" ? " is-selected" : ""}`} disabled={!isHost} onClick={() => sendRoom("room-settings", { botDifficulty: "hard" })}>
          {lang === "th" ? "บอทโหด" : "Hard AI"}
        </button>
      </div>
    </div>
  );
}


function SoloModeFields() {
  const { lang, setupTab, playerCount, setPlayerCount, soloReformation, setSoloReformation, soloBotDifficulty, setSoloBotDifficulty, soloFastBots, setSoloFastBots, firstSeat, setFirstSeat, name, game, t } = useAppView();
  return (
<div className="mode-fields__set" aria-hidden={setupTab !== "solo"} inert={setupTab !== "solo"}>
                    <SoloPlayerSettings />
                    <SoloExpansionSettings />
                    <SoloBotSettings />
                  </div>
  );
}




function SoloPlayerSettings() {
  const { lang, playerCount, setPlayerCount, firstSeat, setFirstSeat, name, t } = useAppView();
  return (
<div className="solo-pickers">
                      <div className="field-group">
                        <span className="field-label">{t("players")}</span>
                        <div className="choice-pills" role="group">
                          {Array.from({ length: 9 }, (_, i) => i + 2).map((n) => (
                            <button
                              key={n}
                              type="button"
                              className={`choice-pill${playerCount === n ? " is-selected" : ""}`}
                              onClick={() => { setPlayerCount(n); setFirstSeat((s) => (s < 0 ? -1 : Math.min(s, n - 1))); }}
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="field-group">
                        <span className="field-label">{t("firstTurn")}</span>
                        <div className="choice-pills" role="group">
                          <button
                            type="button"
                            className={`choice-pill${firstSeat === -1 ? " is-selected" : ""}`}
                            onClick={() => { setFirstSeat(-1); }}
                          >
                            {lang === "th" ? "สุ่ม" : "Random"}
                          </button>
                          {Array.from({ length: playerCount }, (_, idx) => (
                            <button
                              key={idx}
                              type="button"
                              className={`choice-pill${firstSeat === idx ? " is-selected" : ""}`}
                              onClick={() => { setFirstSeat(idx); }}
                            >
                              {idx === 0 ? (name || (lang === "th" ? "คุณ" : "You")) : `${lang === "th" ? "บอท" : "Bot"} ${idx}`}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
  );
}


function SoloExpansionSettings() {
  const { lang, playerCount, soloReformation, setSoloReformation, game } = useAppView();
  return (
<div className="field-group expansion-picker">
                      <span className="field-label">{lang === "th" ? "โหมดภาคเสริม" : "Expansion mode"}</span>
                      <div className="choice-pills" role="group" aria-label={lang === "th" ? "เลือกโหมดเกม" : "Choose game mode"}>
                        <button type="button" className={`choice-pill${!soloReformation ? " is-selected" : ""}`} aria-pressed={!soloReformation} onClick={() => setSoloReformation(false)}>
                          Classic
                        </button>
                        <button type="button" className={`choice-pill${soloReformation ? " is-selected" : ""}`} aria-pressed={soloReformation} onClick={() => setSoloReformation(true)}>
                          Reformation
                        </button>
                      </div>
                      {playerCount > 6 && (
                        <p className="field-hint">
                          {playerCount <= 8
                            ? (lang === "th" ? "ผู้เล่น 7–8 คน ใช้ไพ่บทบาทละ 4 ใบ (รวม 20 ใบ)" : "7–8 players use 4 copies of each role (20 cards).")
                            : (lang === "th" ? "ผู้เล่น 9–10 คน ใช้ไพ่บทบาทละ 5 ใบ (รวม 25 ใบ)" : "9–10 players use 5 copies of each role (25 cards).")}
                        </p>
                      )}
                      <p className="field-hint">
                        {soloReformation
                          ? (lang === "th" ? "แบ่งฝ่าย Loyalist / Reformist · เพิ่ม Inquisitor และคลังกลาง" : "Choose factions · add the Inquisitor and Treasury Reserve")
                          : (lang === "th" ? "กติกา Coup พื้นฐาน" : "Play with the base Coup rules")}
                      </p>
                    </div>
  );
}


function SoloBotSettings() {
  const { lang, soloBotDifficulty, setSoloBotDifficulty, soloFastBots, setSoloFastBots } = useAppView();
  return (
<div className="form-row solo-ai-row">
                      <div className="field-group">
                        <span className="field-label">{lang === "th" ? "ความฉลาดบอท" : "Bot AI"}</span>
                        <div className="choice-pills" role="group">
                          <button type="button" className={`choice-pill${soloBotDifficulty === "normal" ? " is-selected" : ""}`} onClick={() => setSoloBotDifficulty("normal")}>
                            {lang === "th" ? "ปกติ" : "Standard"}
                          </button>
                          <button type="button" className={`choice-pill${soloBotDifficulty === "hard" ? " is-selected" : ""}`} onClick={() => setSoloBotDifficulty("hard")}>
                            {lang === "th" ? "โหด (Smart AI)" : "Hard (Smart AI)"}
                          </button>
                        </div>
                      </div>
                      <div className="field-group">
                        <span className="field-label">{lang === "th" ? "ความเร็วบอท" : "Bot speed"}</span>
                        <div className="choice-pills" role="group">
                          <button type="button" className={`choice-pill${!soloFastBots ? " is-selected" : ""}`} onClick={() => setSoloFastBots(false)}>
                            {lang === "th" ? "ปกติ" : "Normal"}
                          </button>
                          <button type="button" className={`choice-pill${soloFastBots ? " is-selected" : ""}`} onClick={() => setSoloFastBots(true)}>
                            <FastForward size={13} /> {lang === "th" ? "เร็ว" : "Fast"}
                          </button>
                        </div>
                      </div>
                    </div>
  );
}

function CreateModeFields() {
  const { lang, setupTab, createPublic, setCreatePublic, createBotDifficulty, setCreateBotDifficulty, t } = useAppView();
  return (
<div className="mode-fields__set" aria-hidden={setupTab !== "create"} inert={setupTab !== "create"}>
                    <div className="mode-fields__set--note" style={{ marginBottom: 12 }}>
                      <p><Eye size={18} /><span>{t("hostNote")}</span></p>
                    </div>
                    <div className="form-row solo-ai-row">
                      <div className="field-group">
                        <span className="field-label">{lang === "th" ? "การมองเห็นห้อง" : "Visibility"}</span>
                        <div className="choice-pills" role="group">
                          <button type="button" className={`choice-pill${!createPublic ? " is-selected" : ""}`} onClick={() => setCreatePublic(false)}>
                            <Lock size={13} /> {lang === "th" ? "ส่วนตัว" : "Private"}
                          </button>
                          <button type="button" className={`choice-pill${createPublic ? " is-selected" : ""}`} onClick={() => setCreatePublic(true)}>
                            <Globe size={13} /> {lang === "th" ? "สาธารณะ" : "Public"}
                          </button>
                        </div>
                      </div>
                      <div className="field-group">
                        <span className="field-label">{lang === "th" ? "ความฉลาดบอท" : "Bot AI"}</span>
                        <div className="choice-pills" role="group">
                          <button type="button" className={`choice-pill${createBotDifficulty === "normal" ? " is-selected" : ""}`} onClick={() => setCreateBotDifficulty("normal")}>
                            {lang === "th" ? "ปกติ" : "Standard"}
                          </button>
                          <button type="button" className={`choice-pill${createBotDifficulty === "hard" ? " is-selected" : ""}`} onClick={() => setCreateBotDifficulty("hard")}>
                            {lang === "th" ? "โหด (Smart)" : "Hard (Smart)"}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
  );
}


function JoinModeFields() {
  const { lang, setupTab, playerCount, publicRooms, loadingPublicRooms, name, roomCodeInput, setRoomCodeInput, roomId, spectatorCount, lobby, t, showToast, fetchPublicRooms, connectRoom } = useAppView();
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
                            const specName = name.trim().slice(0, 22) || (lang === "th" ? "ผู้ชม" : "Spectator");
                            connectRoom("spectate", { name: specName, roomCode: code });
                          }}
                        >
                          <Eye size={15} /> {lang === "th" ? "เข้าชม" : "Spectate"}
                        </button>
                      </div>
                    </div>

                    <div className="public-rooms">
                      <div className="public-rooms__head">
                        <span className="field-label">{lang === "th" ? "ห้องสาธารณะที่เปิดอยู่" : "Public rooms"}</span>
                        <button
                          type="button"
                          className="public-rooms__refresh"
                          onClick={() => void fetchPublicRooms()}
                          disabled={loadingPublicRooms}
                          aria-label={lang === "th" ? "รีเฟรชรายการห้อง" : "Refresh rooms"}
                        >
                          <RefreshCw size={13} className={loadingPublicRooms ? "is-spinning" : ""} />
                          <span>{lang === "th" ? "รีเฟรช" : "Refresh"}</span>
                        </button>
                      </div>
                      {publicRooms.length === 0 ? (
                        <p className="public-rooms__empty">
                          {loadingPublicRooms
                            ? (lang === "th" ? "กำลังค้นหาห้อง…" : "Loading public rooms…")
                            : (lang === "th" ? "ยังไม่มีห้องสาธารณะ — สร้างห้องแล้วเปิดเป็นสาธารณะได้เลย" : "No public rooms open right now.")}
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
                                  {room.playerCount}/{room.maxPlayers} {lang === "th" ? "คน" : "p"} · {room.reformation ? "Reformation" : "Classic"} · {room.botDifficulty === "hard" ? (lang === "th" ? "บอทโหด" : "Hard AI") : (lang === "th" ? "บอทปกติ" : "Std AI")}
                                  {room.spectatorCount > 0 ? ` · ${room.spectatorCount} ${lang === "th" ? "ชม" : "spec"}` : ""}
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
                                    {lang === "th" ? "เข้าร่วม" : "Join"}
                                  </button>
                                )}
                                {(room.status === "playing" || room.playerCount >= room.maxPlayers) && (
                                  <button
                                    type="button"
                                    className="button button--quiet"
                                    onClick={() => {
                                      const specName = name.trim().slice(0, 22) || (lang === "th" ? "ผู้ชม" : "Spectator");
                                      connectRoom("spectate", { name: specName, roomCode: room.roomId });
                                    }}
                                  >
                                    <Eye size={13} /> {lang === "th" ? "ชม" : "Watch"}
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
  const { lang, reduceMotion, soloReformation, gyroEnabled, setGyroEnabled, gyroGranted, setGyroGranted, name, lobby, playerStats, setPlayerStats, showProfile, setShowProfile, game, inspectRole, setInspectRole, showRules, setShowRules, showReference, setShowReference, t, showReformationRules } = useAppView();
  return (
    <>
      {inspectRole && (
        <CardInspectModal
          role={inspectRole}
          roles={game?.reformation || lobby?.reformation || soloReformation ? REFORMATION_ROLE_IDS : ROLE_IDS}
          lang={lang}
          reformation={Boolean(game?.reformation || lobby?.reformation || soloReformation)}
          reduceMotion={reduceMotion}
          gyroEnabled={gyroEnabled}
          gyroGranted={gyroGranted}
          onSelectRole={setInspectRole}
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

function ChatDrawer() {
  const { lang, screen, roomId, chatMessages, chatOpen, setChatOpen, chatDrawerRef, handleChatSubmit } = useAppView();
  // The draft lives here so a keystroke re-renders the chat alone, not every screen that reads the app view.
  const [chatDraft, setChatDraft] = useState("");
  // A draft belongs to one room: it is dropped when the room changes, as the session reset used to do.
  useEffect(() => {
    setChatDraft("");
  }, [roomId]);
  return (
    <>
      {roomId && (screen === "lobby" || screen === "game") && (
        <>
          {chatOpen && (
            <div
              className="chat-backdrop"
              aria-hidden="true"
              onClick={() => setChatOpen(false)}
            />
          )}
          <aside
            ref={chatDrawerRef}
            className="room-card room-chat chat-drawer"
            data-open={chatOpen}
            aria-label={lang === "th" ? "แชตในห้อง" : "Room chat"}
          >
            <div className="room-card__heading">
              <div><MessageCircle size={16} /><h2>{lang === "th" ? "แชตในห้อง" : "Room chat"}</h2></div>
              <div className="room-chat__head-right">
                <span>{chatMessages.length}/40</span>
                <button
                  type="button"
                  className="icon-button chat-drawer__close"
                  aria-label={lang === "th" ? "ปิดแชต" : "Close chat"}
                  onClick={() => setChatOpen(false)}
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <ChatMessageList />
            <form className="room-chat__form" onSubmit={(event) => { if (handleChatSubmit(event, chatDraft)) setChatDraft(""); }}>
              <label className="sr-only" htmlFor="room-chat-input">{lang === "th" ? "ข้อความแชต" : "Chat message"}</label>
              <input
                id="room-chat-input"
                value={chatDraft}
                maxLength={140}
                onChange={(event) => setChatDraft(event.target.value)}
                placeholder={lang === "th" ? "พิมพ์ข้อความไม่เกิน 140 ตัวอักษร" : "Message (up to 140 characters)"}
              />
              <button
                type="submit"
                className="button button--primary"
                data-no-tap
                disabled={!chatDraft.trim()}
                aria-label={lang === "th" ? "ส่งข้อความ" : "Send message"}
              >
                <Send size={15} />
              </button>
            </form>
          </aside>
        </>
      )}
    </>
  );
}

function ChatMessageList() {
  const { lang, myId, isSpectator, roomHostId, chatMessages, chatLogRef, t } = useAppView();
  return (
<div
              className="room-chat__messages"
              ref={chatLogRef}
              role="log"
              aria-live="polite"
              aria-relevant="additions"
            >
              {chatMessages.length === 0 ? (
                <p className="room-chat__empty">{lang === "th" ? "ยังไม่มีข้อความ…" : "No messages yet…"}</p>
              ) : chatMessages.map((entry, idx) => {
                const mine = entry.playerId === myId;
                const prev = idx > 0 ? chatMessages[idx - 1] : undefined;
                const grouped = Boolean(prev && prev.playerId === entry.playerId && entry.ts - prev.ts < 90_000);
                const isSenderHost = Boolean(roomHostId && entry.playerId === roomHostId);
                return (
                  <div
                    key={entry.id}
                    className={`chat-row ${mine ? "is-mine" : "is-other"}${grouped ? " is-grouped" : ""}`}
                  >
                    {!grouped && (
                      <div className="chat-meta">
                        <b className="chat-author">{mine ? t("you") : entry.playerName}</b>
                        {!mine && isSenderHost && <span className="chat-host-tag">HOST</span>}
                        {entry.isSpectator && <span className="chat-spec-tag">{lang === "th" ? "ผู้ชม" : "SPEC"}</span>}
                      </div>
                    )}
                    <div className="chat-bubble">{entry.text}</div>
                  </div>
                );
              })}
            </div>
  );
}


interface GameTableProps {
  game: GameView;
  hand: GameView["players"][number] | undefined;
  waitingPlayerId: string | null | undefined;
  waitingPhaseLabel: string;
  afkIdSet: Set<string>;
  activeFactionCount: number;
  activeActionObj: (typeof ACTIONS)[number];
  activeActionTargetsRival: boolean;
  tableTurnText: string;
  liveMoveText: string;
}

function GameTable(props: GameTableProps) {
  const { game, hand, waitingPlayerId, waitingPhaseLabel, afkIdSet, activeFactionCount, activeActionObj, activeActionTargetsRival, tableTurnText, liveMoveText } = props;
  const { lang, reduceMotion, roomId, myId, turnDeadline, scores, seatReactions, setSeatReactions, selectedTarget, setSelectedTarget, setTurnModalHidden, t, handleInspectRole, sendRoom, isWinner, isMyAction, autoPassChallenge, setAutoPassChallenge, soloFastBots, setSoloFastBots, isSpectator } = useAppView();
  return (
<section className="table-board">
                  <div className="table-board__rim">
                    <div className="table-board__header">
                      <span>{t("court")} · {game.players.filter((p) => p.alive).length} / {game.players.length}</span>
                      <span className="table-board__turn">
                        <Crown size={14} /> {tableTurnText}
                        <TurnTimerBadge deadline={roomId && !isWinner ? turnDeadline : null} />
                      </span>
                      <span data-treasury className="table-board__treasury"><Coin3D size={18} reduceMotion={reduceMotion} />{t("treasury")} <b>∞</b></span>
                      {game.reformation && <TreasuryReserveCard coins={game.treasuryReserve} lang={lang} reduceMotion={reduceMotion} />}
                    </div>
                    <CardTrackerBar game={game} lang={lang} onInspectRole={handleInspectRole} />
                    <SeatGrid {...props} />
                    <div className="table-live-banner" aria-live="polite">
                      <span className="table-live-banner__dot" aria-hidden="true" />
                      <span>{liveMoveText}</span>
                    </div>
                    <TableControls />
                  </div>
                </section>
  );
}

interface GameDockProps {
  game: GameView;
  hand: GameView["players"][number] | undefined;
  handCoins: number;
  waitText: string;
  unopenedSlotSet: Set<number>;
  waitingPhaseLabel: string;
}

function GameDock({ game, hand, handCoins, waitText, unopenedSlotSet, waitingPhaseLabel }: GameDockProps) {
  const { isSpectator, isWinner } = useAppView();
  return (
      <div className={`play-dock play-dock--clean${!isWinner && !isSpectator ? " play-dock--mobile-hud" : ""}`}>
        {isSpectator ? (
          <SpectatorDockStatus waitText={waitText} />
        ) : (
          <div className="play-dock__hud">
            <PlayerHandPanel hand={hand} handCoins={handCoins} unopenedSlotSet={unopenedSlotSet} />
            {!isWinner && <GameTurnStatus waitText={waitText} waitingPhaseLabel={waitingPhaseLabel} />}
          </div>
        )}
        <ChroniclePanel game={game} />
      </div>
  );
}

function SpectatorDockStatus({ waitText }: { waitText: string }) {
  const { lang, restartGame } = useAppView();
  return (
    <div className="play-dock__hud">
      <section className="turn-status-bar">
        <div className="decision-idle"><Eye size={15} /><span>{waitText}</span></div>
        <button type="button" className="button button--quiet" onClick={restartGame}>
          {lang === "th" ? "ออกจากการรับชม" : "Leave spectate"}
        </button>
      </section>
    </div>
  );
}

function GameTurnStatus({ waitText, waitingPhaseLabel }: { waitText: string; waitingPhaseLabel: string }) {
  const { needsMyInput, isMyAction, t, setTurnModalHidden } = useAppView();
  return (
    <section className={`turn-status-bar${needsMyInput ? " is-ready" : ""}`}>
      {needsMyInput ? (
        <>
          <div className="turn-status-bar__copy">
            <span className="eyebrow">{t("yourTurn")}</span>
            <span>{isMyAction ? t("chooseAction") : waitingPhaseLabel}</span>
          </div>
          <button type="button" className="button button--primary" onClick={() => setTurnModalHidden(false)}>
            {isMyAction ? t("openTurnModal") : t("openDecisionModal")} <ArrowRight size={15} />
          </button>
        </>
      ) : (
        <div className="decision-idle"><i className="live-dot" /><span>{waitText}</span></div>
      )}
    </section>
  );
}


function TableControls() {
  return (
    <div className="table-controls-row">
      <ReactionBar />
      <QuickToggles />
    </div>
  );
}

function ReactionBar() {
  const { lang, sendReaction } = useAppView();
  return (
    <div className="reaction-bar" role="group" aria-label={lang === "th" ? "ส่งรีแอ็กชัน" : "Send reaction"}>
      {REACTION_EMOJIS.map((emoji) => (
        <button
          key={emoji}
          type="button"
          className="reaction-btn"
          onClick={() => sendReaction(emoji)}
        >
          {emoji}
        </button>
      ))}
    </div>
  );
}

function QuickToggles() {
  const { isSpectator, isWinner, roomId } = useAppView();
  if (isSpectator || isWinner) return null;
  return (
    <div className="quick-toggles">
      <AutoPassToggle />
      {!roomId && <SoloSpeedToggle />}
    </div>
  );
}

function AutoPassToggle() {
  const { lang, autoPassChallenge, setAutoPassChallenge } = useAppView();
  return (
    <button
      type="button"
      className={"quick-toggle-pill" + (autoPassChallenge ? " is-active" : "")}
      aria-pressed={autoPassChallenge}
      onClick={() => setAutoPassChallenge((value) => !value)}
      title={lang === "th" ? "ผ่านช่วงท้าทายคำกล่าวอ้างอัตโนมัติ (ไม่ข้ามการบล็อกหรือเสียไพ่)" : "Auto-pass non-lethal challenge prompts"}
    >
      {lang === "th"
        ? "ผ่านท้าทายอัตโนมัติ: " + (autoPassChallenge ? "เปิด" : "ปิด")
        : "Auto-Pass: " + (autoPassChallenge ? "ON" : "OFF")}
    </button>
  );
}

function SoloSpeedToggle() {
  const { lang, soloFastBots, setSoloFastBots } = useAppView();
  return (
    <button
      type="button"
      className={"quick-toggle-pill" + (soloFastBots ? " is-active" : "")}
      aria-pressed={soloFastBots}
      onClick={() => setSoloFastBots((value) => !value)}
      title={lang === "th" ? "เร่งจังหวะการคิดของบอทให้ไวขึ้น" : "Speed up Solo bot turns"}
    >
      <FastForward size={12} /> {lang === "th"
        ? "บอทไว: " + (soloFastBots ? "เปิด" : "ปิด")
        : "Fast AI: " + (soloFastBots ? "ON" : "OFF")}
    </button>
  );
}

function SeatGrid(props: GameTableProps) {
  const { game, hand, waitingPlayerId, waitingPhaseLabel, afkIdSet, activeFactionCount, activeActionObj, activeActionTargetsRival } = props;
  const { lang, reduceMotion, name, roomId, myId, turnDeadline, scores, seatReactions, selectedTarget, setSelectedTarget, setTurnModalHidden, t, handleInspectRole, isWinner, isMyAction } = useAppView();
  return (
<div className="seat-grid" data-seats={game.players.length}>
                      {game.players.map((player, seatIdx) => {
                        const seatIsWinner = Boolean(isWinner && game.winnerId === player.id);
                        const active = !isWinner && game.currentPlayerId === player.id;
                        const isNext = !isWinner && player.alive && game.nextPlayerId === player.id && !active;
                        const isWaiting = waitingPlayerId === player.id;
                        const isYou = player.id === myId;
                        const factionRestricted = game.reformation && activeFactionCount > 1 && activeActionObj.id !== "convertOther";
                        const targetable = isMyAction && !isYou && player.alive && activeActionTargetsRival && (!factionRestricted || player.faction !== hand?.faction);
                        const targeted = targetable && selectedTarget === player.id;
                        return (
                          <div
                            key={player.id}
                            data-seat-player={player.id}
                            className={`seat-card${active ? " is-active" : ""}${isNext ? " is-next" : ""}${seatIsWinner ? " is-winner" : ""}${isWaiting ? " is-waiting-action" : ""}${isYou ? " is-you" : ""}${player.alive ? "" : " is-out"}${targetable ? " is-targetable" : ""}${targeted ? " is-targeted" : ""}`}
                            role={targetable ? "button" : "article"}
                            tabIndex={targetable ? 0 : undefined}
                            aria-pressed={targetable ? targeted : undefined}
                            onClick={targetable ? () => { setSelectedTarget(player.id); setTurnModalHidden(false); } : undefined}
                            onKeyDown={targetable ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelectedTarget(player.id); setTurnModalHidden(false); } } : undefined}
                          >
                            {isWaiting && <span className="seat-waiting-scan" aria-hidden="true" />}
                            {seatIsWinner && (
                              <span className="seat-winner-aura" aria-hidden="true">
                                <i>✦</i><i>✦</i><i>•</i><i>✦</i><i>✦</i>
                              </span>
                            )}
                            {seatReactions[player.id] && (
                              <span key={seatReactions[player.id].id} className="seat-reaction-bubble" aria-hidden="true">
                                {seatReactions[player.id].emoji}
                              </span>
                            )}
                            <div className="seat-card__head">
                              <span className="seat-monogram">
                                {seatIsWinner ? <Crown size={18} /> : initials(player.name)}
                              </span>
                              <div className="seat-name">
                                <strong>
                                  {player.name}
                                  {isYou && <> <em>{t("you")}</em></>}
                                  {player.faction && (
                                    <span className={`faction-badge faction-badge--${player.faction}`}>
                                      {player.faction === "loyalist" ? (lang === "th" ? "ฝ่ายผู้ภักดี" : "Loyalist") : (lang === "th" ? "ฝ่ายปฏิรูป" : "Reformist")}
                                    </span>
                                  )}
                                  {roomId && (scores[player.id] ?? 0) > 0 && (
                                    <span className="seat-wins" title={lang === "th" ? "จำนวนครั้งที่ชนะ" : "Wins"}>★ {scores[player.id]}</span>
                                  )}
                                  {afkIdSet.has(player.id) && <span className="seat-afk">AFK · BOT</span>}
                                </strong>
                                {seatIsWinner ? (
                                  <span className="seat-winner-pill">
                                    <Crown size={12} />
                                    <span>{lang === "th" ? "ผู้ชนะแห่งราชสำนัก" : "Court Victor"}</span>
                                  </span>
                                ) : isWaiting ? (
                                  <SeatWaitBadge
                                    deadline={roomId && !isWinner ? turnDeadline : null}
                                    label={waitingPhaseLabel}
                                  />
                                ) : (
                                  <small>{!player.alive ? t("eliminated") : active ? (isYou ? t("yourTurn") : t("activeTurn")) : isNext ? <span className="seat-next-pill">{t("nextTurn")}</span> : `${t("seat")} ${String(seatIdx + 1).padStart(2, "0")}`}</small>
                                )}
                              </div>
                              <span className="seat-coin"><Coin3D size={20} reduceMotion={reduceMotion} /><b>{player.coins}</b></span>
                            </div>
                            <div className="influence-row">
                              {game.reformation && player.faction && <FactionCard faction={player.faction} lang={lang} />}
                              {player.influence.map((card) =>
                                card.role ? (
                                  <div
                                    key={card.index}
                                    className="influence-face"
                                    title={card.faceUp ? `${ROLES[card.role].name} (${lang === "th" ? "เปิดทิ้งแล้ว" : "Eliminated"})` : ROLES[card.role].name}
                                  >
                                    <RoleCard
                                      role={card.role}
                                      lang={lang}
                                      compact
                                      micro
                                      revealed={card.faceUp}
                                      reduceMotion={reduceMotion}
                                      onInspect={!targetable ? handleInspectRole : undefined}
                                    />
                                  </div>
                                ) : (
                                  <CardBack key={card.index} tiny label={t("hidden")} />
                                ),
                              )}
                            </div>
                            {(game.claimHistory?.[player.id]?.length ?? 0) > 0 && (
                              <div className="seat-claims" aria-label={lang === "th" ? "บทบาทที่เคยอ้าง" : "Claimed roles"}>
                                <span className="seat-claims__label">{lang === "th" ? "อ้าง:" : "Claims:"}</span>
                                {game.claimHistory[player.id].map((r) => (
                                  <span
                                    key={r}
                                    className="seat-claim-chip"
                                    style={{ "--role-color": roleColor(r) } as CSSProperties}
                                  >
                                    {ROLES[r].name}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
  );
}


interface PlayerHandPanelProps {
  hand: GameView["players"][number] | undefined;
  handCoins: number;
  unopenedSlotSet: Set<number>;
}
function PlayerHandPanel({ hand, handCoins, unopenedSlotSet }: PlayerHandPanelProps) {
  const { lang, muted, reduceMotion, setUnopenedSlots, t, handleInspectRole, isWinner } = useAppView();
  return (
<section className="hand-panel">
                      <div className="hand-heading">
                        <div>
                          <p className="eyebrow">{t("privateHand")}</p>
                          <h2>{t("cardHand")}</h2>
                        </div>
                        <div className="hand-meta">
                          <span className="hand-coins"><Coin3D size={22} reduceMotion={reduceMotion} /><b>{handCoins}</b></span>
                          <span className="hand-count">{hand?.influence.filter((c) => !c.faceUp).length ?? 0} / 2</span>
                        </div>
                      </div>
                      <div className="hand-cards">
                        {(hand?.influence ?? []).map((card) =>
                          card.role && !card.faceUp && !isWinner && unopenedSlotSet.has(card.index) ? (
                            <button
                              key={card.index}
                              type="button"
                              className="deck-back-card deck-back-card--hand holo-card"
                              data-no-tap
                              onPointerMove={(e) => holoPointerMove(e, reduceMotion)}
                              onPointerLeave={holoPointerLeave}
                              onClick={() => {
                                playCue("reveal", muted);
                                setUnopenedSlots((cur) => cur.filter((i) => i !== card.index));
                              }}
                            >
                              <span className="holo-sheen" aria-hidden="true" />
                              <span className="holo-glare" aria-hidden="true" />
                              <span className="deck-back-card__crest"><Crown size={22} /></span>
                              <span className="deck-back-card__label">{lang === "th" ? "ไพ่ใบใหม่ · แตะเปิดดู" : "New card · Tap to flip"}</span>
                            </button>
                          ) : card.role ? (
                            <RoleCard
                              key={card.index}
                              role={card.role}
                              lang={lang}
                              compact
                              revealed={card.faceUp}
                              reduceMotion={reduceMotion}
                              onInspect={handleInspectRole}
                            />
                          ) : (
                            <CardBack key={card.index} label={t("hidden")} />
                          ),
                        )}
                      </div>
                    </section>
  );
}

interface ChroniclePanelProps {
  game: GameView;
}
function ChroniclePanel({ game }: ChroniclePanelProps) {
  const { lang, chronicleItems } = useAppView();
  return (
<section className="chronicle">
                    <div className="panel-card__heading">
                      <span className="eyebrow">03 / {lang === "th" ? "บันทึก" : "CHRONICLE"}</span>
                      <span className="chronicle-counter">{String(game.log.length).padStart(2, "0")}</span>
                    </div>
                    <div className="chronicle-list" role="region" aria-label={lang === "th" ? "บันทึก" : "Chronicle"} tabIndex={0}>
                      {chronicleItems.map((entry) => (
                        <p key={entry.key} className={`chronicle-entry chronicle-entry--${entry.kind}${entry.isLatest ? " is-latest" : ""}`}>
                          <span className="chronicle-badge" aria-hidden="true">{entry.tag}</span>
                          <span className="chronicle-text">{entry.nodes}</span>
                        </p>
                      ))}
                    </div>
                  </section>
  );
}


interface GameToplineProps {
  game: GameView;
  endHeading: string;
}
function GameTopline({ game, endHeading }: GameToplineProps) {
  const { lang, roomId, spectatorCount, roundNumber, setShowReference, t, isWinner, confirmLeaveAndRestart, copyInviteLink } = useAppView();
  return (
    <>
<section className="game-topline">
              <div className="game-topline__left">
                <h1>{isWinner ? endHeading : t("statusPlaying")}</h1>
                {roomId && roundNumber > 1 && (
                  <span className="turn-stamp">{lang === "th" ? `รอบ ${roundNumber}` : `R${roundNumber}`}</span>
                )}
                {game.reformation && <span className="turn-stamp">Reformation</span>}
                {game.botDifficulty === "hard" && <span className="turn-stamp">Smart AI</span>}
                {spectatorCount > 0 && (
                  <span className="turn-stamp" title={lang === "th" ? "ผู้ชมที่กำลังดูอยู่" : "Spectators watching"}>
                    <Eye size={12} /> {spectatorCount}
                  </span>
                )}
                <span className="turn-stamp">{t("turn")} {String(game.turnNumber).padStart(2, "0")}</span>
              </div>
              <div className="game-topline__right">
                <button
                  type="button"
                  className="icon-button icon-button--outlined"
                  onClick={() => setShowReference(true)}
                  aria-label={t("reference")}
                  title={t("reference")}
                >
                  <BookOpen size={17} />
                </button>
                {roomId && (
                  <>
                    <span className="table-chip"><i className="live-dot" />{`${t("roomCode")} ${roomId}`}</span>
                    <button type="button" className="button button--quiet" onClick={copyInviteLink}>
                      <Copy size={14} /> {t("copyLink")}
                    </button>
                  </>
                )}
                {!isWinner && <button type="button" className="button button--quiet" onClick={confirmLeaveAndRestart}>{t("restart")}</button>}
              </div>
            </section>
    </>
  );
}


interface GameToastProps {
}
function GameToast({  }: GameToastProps) {
  const { toast } = useAppView();
  return (
    <>
{toast && <p className={toast.isError ? "inline-error" : "inline-notice"}>{toast.text}</p>}
    </>
  );
}


interface GameSpectatorBannerProps {
}
function GameSpectatorBanner({  }: GameSpectatorBannerProps) {
  const { lang, roomId, isSpectator, joinPending, cancelJoin, sendRoom, t } = useAppView();
  return (
    <>
{isSpectator && (
              <section className="spectator-banner spectator-banner--game">
                <span>
                  <Eye size={15} />{" "}
                  {lang === "th"
                    ? "โหมดผู้ชม · คุณเห็นเฉพาะเหรียญและไพ่ที่เปิดเผยแล้วจนกว่าเกมจะจบ"
                    : "Spectator mode · hidden influence stays concealed until the match ends."}
                </span>
                {joinPending?.by === "spectator" ? (
                  <>
                    <span role="status">
                      <strong>{t(joinPending.forGame ? "joinWaitingGame" : "joinWaiting")}</strong>{" "}
                      {t(joinPending.forGame ? "joinWaitingGameHint" : "joinWaitingHint")}
                    </span>
                    <button type="button" className="button button--quiet" onClick={cancelJoin}>{t("cancel")}</button>
                  </>
                ) : roomId && (
                  <button type="button" className="button button--primary" onClick={() => sendRoom("join-as-player")}>
                    {lang === "th" ? "เข้าร่วมเล่นรอบถัดไป" : "Join next round"} <ArrowRight size={14} />
                  </button>
                )}
              </section>
            )}
    </>
  );
}


interface GameWinnerBannerProps {
  game: GameView;
  winnerPlayer: GameView["players"][number] | null | undefined;
  iWon: boolean;
  endHeading: string;
}
function GameWinnerBanner({ game, winnerPlayer, iWon, endHeading }: GameWinnerBannerProps) {
  const { lang, name, roomId, myId, isHost, lobby, lobbyFirstId, t, sendRoom, restartGame, isWinner } = useAppView();
  return (
    <>
{isWinner && (
              <>
                <div key={`victory-${game.winnerId ?? "unknown"}`} className="victory-celebration" aria-hidden="true">
                  {Array.from({ length: 8 }, (_, index) => <i key={index} className="victory-celebration__star">✦</i>)}
                </div>
                <section className={`winner-banner${iWon ? " is-victory" : ""}`} aria-live="polite">
                  <span className="winner-sigil" aria-hidden="true"><Crown size={28} /></span>
                  <div className="winner-banner__copy">
                    <p className="eyebrow">{endHeading}</p>
                    <h2>{winnerPlayer?.name ?? ""}</h2>
                    <p>{t("winner")}</p>
                  </div>
                  <div className="winner-banner__actions">
                    {roomId ? (
                      isHost ? (
                        <button
                          type="button"
                          className="button button--primary"
                          onClick={() => { sendRoom("rematch", { firstPlayerId: lobbyFirstId, reformation: Boolean(lobby?.reformation ?? game.reformation) }); }}
                        >
                          {lang === "th" ? "เล่นรอบใหม่ในห้องเดิม" : "Rematch in room"} <ArrowRight size={16} />
                        </button>
                      ) : (
                        <p className="waiting-note"><i className="live-dot" />{lang === "th" ? "รอหัวหน้าห้องเริ่มรอบใหม่…" : "Waiting for host to rematch…"}</p>
                      )
                    ) : (
                      <button type="button" className="button button--primary" onClick={restartGame}>
                        {t("anotherRound")} <ArrowRight size={16} />
                      </button>
                    )}
                    {roomId && (
                      <button type="button" className="button button--quiet" onClick={restartGame}>
                        {lang === "th" ? "ออกจากห้อง" : "Leave room"}
                      </button>
                    )}
                  </div>
                </section>
                <Suspense fallback={null}>
                  <LazyMatchSummary game={game} viewerId={myId} lang={lang} />
                </Suspense>
              </>
            )}

    </>
  );
}


interface GameAfkBannerProps {
}
function GameAfkBanner({  }: GameAfkBannerProps) {
  const { lang, roomId, myId, isSpectator, afkIds, sendRoom, isWinner } = useAppView();
  return (
    <>
{roomId && !isWinner && !isSpectator && afkIds.includes(myId) && (
              <section className="afk-banner">
                <div>
                  <p className="eyebrow">{lang === "th" ? "โหมด AFK อัตโนมัติ" : "AFK AUTO-BOT ACTIVE"}</p>
                  <p>{lang === "th" ? "บอทกำลังคุมแทนคุณชั่วคราว กดปุ่มเพื่อกลับมาเล่นเองได้ทันที" : "Auto-Bot is playing for you while AFK. Resume manual control anytime."}</p>
                </div>
                <button type="button" className="button button--primary" onClick={() => sendRoom("resume-control")}>
                  {lang === "th" ? "กลับมาเล่นเอง" : "Resume control"} <ArrowRight size={15} />
                </button>
              </section>
            )}


    </>
  );
}
