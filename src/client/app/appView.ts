import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { m } from "../../paraglide/messages";
import type { GameView } from "../../shared/engine";
import { classifyLog, renderLogTokens } from "../lib/logFormat";
import { useAllyAlert } from "./hooks/useAllyAlert";
import { useExaminedAlert } from "./hooks/useExaminedAlert";
import { useAudioSettings, useScoreMood, useTapSound } from "./hooks/useAudioSettings";
import { useChat } from "./hooks/useChat";
import { useGyro } from "./hooks/useGyro";
import { useHeaderMenus } from "./hooks/useHeaderMenus";
import { useTooltipDismiss } from "./hooks/useTooltipDismiss";
import { useDocumentTitle } from "./hooks/useDocumentTitle";
import { useLanguage } from "./hooks/useLanguage";
import { useLeaveTable } from "./hooks/useLeaveTable";
import { useLiveMedia, useMediaToggles } from "./hooks/useLiveMedia";
import { useLiveValues } from "./hooks/useLiveValues";
import { useMatchTracking } from "./hooks/useMatchTracking";
import { useMotion } from "./hooks/useMotion";
import { useRoomConnection } from "./hooks/useRoomConnection";
import { useRoomState } from "./hooks/useRoomState";
import { useSessionRestore } from "./hooks/useSessionRestore";
import { useMediaQuery } from "./hooks/useMediaQuery";
import { usePublicRooms, useSetupForm, useSetupSubmit } from "./hooks/useSetupForm";
import { useShuffleSetting } from "./hooks/useShuffleSetting";
import { useSoloGame } from "./hooks/useSoloGame";
import { useStoredFlag } from "./hooks/useStoredFlag";
import { useFxEngine, useTableEffects } from "./hooks/useTableEffects";
import { useTableState } from "./hooks/useTableState";
import { useToast } from "./hooks/useToast";
import { turnFlags, useAutoPass, useTurnPrompt } from "./hooks/useTurnPrompt";
import { appBasePath } from "./model";

type AppViewModel = ReturnType<typeof useAppViewModel>;
export const AppViewContext = createContext<AppViewModel | null>(null);

export function useAppView() {
  const view = useContext(AppViewContext);
  if (!view) throw new Error("App view must be rendered inside AppViewContext");
  return view;
}

/** Everything the screens share. Each hook owns one concern; this function only connects them. */
export function useAppViewModel() {
  const language = useLanguage();
  const { lang, t } = language;
  const motion = useMotion();
  const { reduceMotion } = motion;
  const audio = useAudioSettings();
  const shuffle = useShuffleSetting();
  const [soloFastBots, setSoloFastBots] = useStoredFlag("court-solo-fast");
  const [autoPassChallenge, setAutoPassChallenge] = useStoredFlag("court-auto-pass");
  const [showProfile, setShowProfile] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [showReference, setShowReference] = useState(false);
  const { toast, setToast, showToast } = useToast();

  const { form, formActions } = useSetupForm();
  const { room, roomActions } = useRoomState();
  const { table, tableActions } = useTableState();
  const { roomId, myId, isSpectator } = room;
  const { game, dealActive } = table;
  const prevGameRef = useRef<GameView | null>(null);
  const live = useLiveValues({ lang, muted: audio.muted, reduceMotion, dealActive, myId, isSpectator, game });

  const fxRef = useFxEngine(table, reduceMotion, live);
  useScoreMood(table, myId);
  useTapSound(live);
  const gyro = useGyro({ table, reduceMotion, soloReformation: form.soloReformation, showToast });
  const publicRooms = usePublicRooms(table.screen, form.setupTab);
  const { media, ensureLiveMedia, disconnectMedia } = useLiveMedia({ live, roomId, livekitEnabled: room.livekitEnabled, showToast });
  const impact = useTableEffects({ table, tableActions, prevGameRef, fxRef, myId, reduceMotion, live });
  const { soloMatchIdRef, resetMatchTracking, ...tracking } = useMatchTracking(game, room);
  const { runSoloStep, startSoloGame, restoreSolo, seatOrder, stopSolo } = useSoloGame({
    form, formActions, room, roomActions, table, tableActions, live, prevGameRef, soloMatchIdRef, soloFastBots,
    shuffleSetting: shuffle.shuffleSetting, resetMatchTracking, showToast, setToast, t,
  });
  const { sendRoom, connectRoom, resumeRoom, cancelJoin, leaveRoom } = useRoomConnection({
    room, roomActions, tableActions, live, setSetupTab: formActions.setSetupTab, ensureLiveMedia, resetMatchTracking,
    showToast, setToast, t,
  });
  useSessionRestore(resumeRoom, restoreSolo);
  const chat = useChat({ live, room, roomActions, sendRoom });
  // On a phone the open chat covers the page, so everything behind it is out of reach until it closes.
  const phone = useMediaQuery("(max-width: 680px)");
  const chatSheetOpen = phone && room.chatOpen && Boolean(roomId) && table.screen !== "setup";
  const mediaToggles = useMediaToggles(ensureLiveMedia, sendRoom);
  const leaving = useLeaveTable({
    name: form.name, table, room, live, prevGameRef, roomActions, tableActions, stopSolo, seatOrder, startSoloGame,
    leaveRoom, disconnectMedia, setToast,
  });
  const handleSetupSubmit = useSetupSubmit(form, { flagField: formActions.flagField, startSoloGame, connectRoom });

  const turn = turnFlags(game, myId, isSpectator);
  useAutoPass({ enabled: autoPassChallenge, table, room, sendRoom, runSoloStep });
  useAllyAlert(table, room, autoPassChallenge, showToast);
  useExaminedAlert(table.game, room.myId, showToast);
  useTurnPrompt(table, turn.needsMyInput, tableActions, live);
  const menus = useHeaderMenus(room.chatOpen, roomActions.setChatOpen);
  useTooltipDismiss();
  useDocumentTitle(table.screen, language.lang);

  const sendReaction = useCallback((emoji: string) => {
    if (roomId) sendRoom("reaction", { emoji });
    else roomActions.showReaction(myId, emoji);
  }, [roomId, sendRoom, myId, roomActions]);

  const copyInviteLink = useCallback(() => {
    const value = roomId ? `${location.origin}${appBasePath()}?room=${encodeURIComponent(roomId)}` : location.href;
    // Insecure pages have no clipboard, and a browser can refuse the write.
    const failed = () => showToast(m["app.copy_failed"]({ link: value }));
    if (navigator.clipboard) navigator.clipboard.writeText(value).then(() => showToast(t("copied"), false), failed);
    else failed();
  }, [roomId, showToast, t]);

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

  return {
    ...language, ...motion, ...audio, ...shuffle, ...form, ...formActions, ...room, ...roomActions, ...table, ...tableActions,
    ...gyro, ...publicRooms, ...impact, ...tracking, ...chat, ...mediaToggles, ...leaving, ...turn, ...menus,
    soloFastBots, setSoloFastBots, autoPassChallenge, setAutoPassChallenge, showProfile,
    setShowProfile, showRules, setShowRules, showReference, setShowReference, toast, setToast, showToast, media,
    runSoloStep, sendRoom, connectRoom, cancelJoin, handleSetupSubmit,
    sendReaction, copyInviteLink, chronicleItems, chatSheetOpen,
    showTurnModal: turn.needsMyInput && !table.turnModalHidden && !dealActive,
    showReformationRules: Boolean(game?.reformation || room.lobby?.reformation || form.soloReformation),
  };
}
