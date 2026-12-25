import { useCallback, useEffect, useRef, type RefObject } from "react";
import {
  answerChallenge,
  chooseInfluence,
  chooseExamineCard,
  chooseStartingFaction,
  completeExamine,
  completeExchange,
  createGame,
  localizeError,
  respondBlock,
  respondChallenge,
  respondEmbezzle,
  shuffleSeats,
  submitAction,
  viewGameForPlayer,
  type GameState,
  type GameView,
} from "../../../shared/engine";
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
} from "../../../shared/bot";
import { playCue, type CueKind } from "../../audio/audio";
import { LOCAL_ID } from "../model";
import type { LiveValues } from "./useLiveValues";
import type { RoomActions } from "./useRoomState";
import type { SetupForm, SetupFormActions } from "./useSetupForm";
import { drawStoredShuffle, type ShuffleSetting } from "./useShuffleSetting";
import type { TableActions, TableState } from "./useTableState";
import type { ShowToast } from "./useToast";

const BOT_NAMES = ["Morrow", "Vela", "Rook", "Sable", "Orrin", "Nyx", "Corvin", "Iris", "Vale"];

const newSoloMatchId = () => `solo:${crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`}`;

/** The move the bot whose turn it is wants to make, or null while the table waits for the player. */
function nextBotMove(eng: GameState): ((game: GameState) => void) | null {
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
  return task;
}

function saveSoloState(eng: GameState, playerName: string, pCount: number, fSeat: number, matchId: string) {
  try {
    sessionStorage.setItem(
      "court-solo-state",
      JSON.stringify({ engine: eng, name: playerName, playerCount: pCount, firstSeat: fSeat, matchId }),
    );
  } catch {
    /* Storage optional */
  }
}

/** A game against bots, run by the engine in this tab and saved so a reload can continue it. */
export function useSoloGame({
  form, formActions, room, roomActions, table, tableActions, live, prevGameRef, soloMatchIdRef, soloFastBots, shuffleSetting,
  resetMatchTracking, showToast, setToast, t,
}: {
  form: SetupForm;
  formActions: SetupFormActions;
  room: { roomId: string | null };
  roomActions: RoomActions;
  table: TableState;
  tableActions: TableActions;
  live: LiveValues;
  prevGameRef: RefObject<GameView | null>;
  soloMatchIdRef: RefObject<string>;
  soloFastBots: boolean;
  shuffleSetting: ShuffleSetting;
  resetMatchTracking: () => void;
  showToast: ShowToast;
  setToast: (toast: null) => void;
  t: (key: string) => string;
}) {
  const { name, playerCount, firstSeat, soloReformation, soloBotDifficulty } = form;
  const { roomId } = room;
  const { screen, game, dealActive, replacementDraw, replacementQueue } = table;
  const engineRef = useRef<GameState | null>(null);
  const botTimerRef = useRef<number>(0);

  const syncSoloView = useCallback((eng: GameState, playerName = name, pCount = playerCount, fSeat = firstSeat) => {
    const view = viewGameForPlayer(eng, LOCAL_ID);
    saveSoloState(eng, playerName, pCount, fSeat, soloMatchIdRef.current);
    tableActions.setGame(view);
  }, [name, playerCount, firstSeat, soloMatchIdRef, tableActions]);

  const runSoloStep = useCallback((fn: (eng: GameState) => void, cue: CueKind | null = "tap") => {
    const eng = engineRef.current;
    if (!eng) return;
    try {
      fn(eng);
      if (cue) playCue(cue, live.current.muted);
      syncSoloView(eng);
    } catch (err) {
      showToast(localizeError(err instanceof Error ? err.message : undefined, live.current.lang) || t("error"));
    }
  }, [syncSoloView, showToast, t, live]);

  // Bots wait while the player is still drawing or flipping a replacement card.
  const replacementPending = replacementDraw !== null || replacementQueue.length > 0;
  useEffect(() => {
    window.clearTimeout(botTimerRef.current);
    if (screen !== "game" || roomId || dealActive || replacementPending || !engineRef.current || !game || game.phase === "finished") return;
    const eng = engineRef.current;
    const task = nextBotMove(eng);
    if (task) {
      const delay = soloFastBots ? 170 + Math.random() * 140 : 540 + Math.random() * 420;
      botTimerRef.current = window.setTimeout(() => runSoloStep(task, eng.phase === "challenge" ? null : "tap"), delay);
    }
    return () => window.clearTimeout(botTimerRef.current);
  }, [screen, roomId, dealActive, replacementPending, game, runSoloStep, soloFastBots]);

  /** Deals a fresh solo table from the current setup choices: seat count, starter, mode and bot difficulty. Seats are drawn at random unless `seatOrder` lists the player ids to keep. */
  const startSoloGame = useCallback((cleanName: string, seatOrder?: string[]) => {
    const defs = [{ id: LOCAL_ID, name: cleanName, isBot: false }];
    BOT_NAMES.slice(0, playerCount - 1).forEach((botName, i) => defs.push({ id: `bot-${i + 1}`, name: botName, isBot: true }));
    const starterIdx = firstSeat < 0 ? Math.floor(Math.random() * defs.length) : Math.min(firstSeat, defs.length - 1);
    const starter = defs[starterIdx] ?? defs[0];
    const shuffleStyle = drawStoredShuffle(shuffleSetting);
    const seated = seatOrder
      ? [...defs].sort((a, b) => seatOrder.indexOf(a.id) - seatOrder.indexOf(b.id))
      : shuffleSeats(defs);
    const eng = createGame(seated, starter.id, undefined, { reformation: soloReformation, botDifficulty: soloBotDifficulty, shuffleStyle });
    engineRef.current = eng;
    prevGameRef.current = null;
    soloMatchIdRef.current = newSoloMatchId();
    resetMatchTracking();
    roomActions.setIsSpectator(false);
    roomActions.setRoomId(null);
    roomActions.setMyId(LOCAL_ID);
    tableActions.clearSelection();
    setToast(null);
    syncSoloView(eng, cleanName, playerCount, firstSeat);
    tableActions.setScreen("game");
    tableActions.setDealActive(true);
  }, [
    playerCount, firstSeat, soloReformation, soloBotDifficulty, shuffleSetting, resetMatchTracking, syncSoloView,
    prevGameRef, soloMatchIdRef, roomActions, tableActions, setToast,
  ]);

  /** Continues the solo game this tab was playing before a reload. */
  const restoreSolo = useCallback(() => {
    const savedSolo = sessionStorage.getItem("court-solo-state");
    if (savedSolo) {
      try {
        const parsed = JSON.parse(savedSolo) as { engine?: GameState; name?: string; playerCount?: number; firstSeat?: number; matchId?: string };
        if (parsed.engine && Array.isArray(parsed.engine.players)) {
          if (!parsed.engine.claimHistory) parsed.engine.claimHistory = {};
          if (!parsed.engine.botDifficulty) parsed.engine.botDifficulty = "normal";
          const restoredMatchId = parsed.matchId || (parsed.engine.phase === "finished"
            ? `solo-legacy:${parsed.engine.players.map((p) => p.id).join(",")}:t${parsed.engine.turnNumber}:w${parsed.engine.winnerId ?? ""}`
            : newSoloMatchId());
          const restoredName = parsed.name || "";
          const restoredCount = Number(parsed.playerCount || parsed.engine.players.length);
          const restoredFirst = typeof parsed.firstSeat === "number" ? parsed.firstSeat : -1;
          soloMatchIdRef.current = restoredMatchId;
          engineRef.current = parsed.engine;
          saveSoloState(parsed.engine, restoredName, restoredCount, restoredFirst, restoredMatchId);
          formActions.setName(restoredName);
          formActions.setPlayerCount(restoredCount);
          formActions.setFirstSeat(restoredFirst);
          formActions.setSoloReformation(Boolean(parsed.engine.reformation));
          formActions.setSoloBotDifficulty(parsed.engine.botDifficulty);
          roomActions.setMyId(LOCAL_ID);
          roomActions.setRoomId(null);
          tableActions.setGame(viewGameForPlayer(parsed.engine, LOCAL_ID));
          tableActions.setScreen("game");
        }
      } catch {
        sessionStorage.removeItem("court-solo-state");
      }
    }
  }, [formActions, roomActions, tableActions, soloMatchIdRef]);

  const seatOrder = useCallback(() => engineRef.current?.players.map((player) => player.id), []);

  const stopSolo = useCallback(() => {
    window.clearTimeout(botTimerRef.current);
    sessionStorage.removeItem("court-solo-state");
    engineRef.current = null;
  }, []);

  return { runSoloStep, startSoloGame, restoreSolo, seatOrder, stopSolo };
}
