import { m } from "../../../paraglide/messages";
import { ACTIONS, ROLES, formatLog, type GameView, type Lang } from "../../../shared/engine";

/** What the table is waiting for. A phase without an entry reads as an exchange. */
const PHASE_LABELS: Partial<Record<GameView["phase"], () => string>> = {
  chooseFaction: m["app.phase_choose_faction"],
  action: m["app.phase_action"],
  challenge: m["app.phase_challenge"],
  block: m["app.phase_block"],
  prove: m["app.phase_prove"],
  loseInfluence: m["app.phase_lose_influence"],
  examineSelect: m["app.phase_examine_select"],
  examine: m["app.phase_examine"],
  embezzleResponse: m["app.phase_embezzle_response"],
};

interface Viewer {
  myId: string;
  myTurn: boolean;
  lang: Lang;
  t: (key: string) => string;
}

const nameOf = (game: GameView, id?: string | null) => game.players.find((player) => player.id === id)?.name ?? "";

/** Who the table waits for and how the screen words it. */
export function tableStatus(game: GameView, viewer: Viewer) {
  const { myId, t } = viewer;
  const finished = game.phase === "finished";
  const winnerPlayer = finished ? game.players.find((p) => p.id === game.winnerId) : null;
  const iWon = finished && game.winnerId === myId;
  const waitingPlayerId = finished ? null : game.phase === "action" ? game.currentPlayerId : game.currentResponderId;
  const waitingPlayer = waitingPlayerId ? game.players.find((p) => p.id === waitingPlayerId) : null;
  const waitingPhaseLabel = (PHASE_LABELS[game.phase] ?? m["app.phase_exchange"])();
  const turnText = finished
    ? `${winnerPlayer?.name ?? ""} ${t("winner")}`.trim()
    : waitingPlayer && game.phase !== "action"
      ? `${waitingPlayer.name} · ${waitingPhaseLabel}`
      : `${nameOf(game, game.currentPlayerId)} · ${viewer.myTurn ? t("yourTurn") : t("activeTurn")}`;
  return {
    winnerPlayer,
    iWon,
    endHeading: iWon ? t("endTitle") : m["app.game_over"](),
    waitingPlayerId,
    waitingPhaseLabel,
    waitText: waitingPlayer
      ? m["app.waiting_for_player"]({ name: waitingPlayer.name, phase: waitingPhaseLabel })
      : t("waiting"),
    tableTurnText: finished ? turnText : withNextPlayer(turnText, game, waitingPlayerId, viewer),
    liveMoveText: finished ? turnText : liveMove(game, viewer.lang) ?? turnText,
  };
}

function withNextPlayer(turnText: string, game: GameView, waitingPlayerId: string | null, { myId, t }: Viewer) {
  if (game.nextPlayerId === game.currentPlayerId || game.nextPlayerId === waitingPlayerId) return turnText;
  const next = game.players.find((p) => p.id === game.nextPlayerId);
  return next ? `${turnText} · ${t("nextTurn")}: ${next.id === myId ? t("you") : next.name}` : turnText;
}

/** The move being answered, or the latest log line between moves. */
function liveMove(game: GameView, lang: Lang) {
  const p = game.pending;
  if (!p) {
    const latest = game.log.at(-1);
    return latest ? formatLog(latest, lang) : null;
  }
  const actObj = ACTIONS.find((a) => a.id === p.action.id);
  const action = actObj ? (lang === "th" ? actObj.nameTh : actObj.name) : p.action.id;
  const actor = nameOf(game, p.actorId);
  if (p.blockerId && p.blockRole) {
    return m["app.live_block"]({ blocker: nameOf(game, p.blockerId), actor, action, role: ROLES[p.blockRole].name });
  }
  const claim = p.role ? `${m["app.live_claims"]({ role: ROLES[p.role].name })} · ` : "";
  const target = nameOf(game, p.action.targetId);
  return `${actor} ${claim}${action}${target ? ` → ${target}` : ""}`;
}
