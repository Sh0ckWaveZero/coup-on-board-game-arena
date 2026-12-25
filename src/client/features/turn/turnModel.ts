import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import {
  ACTIONS,
  TEXT,
  type ActionId,
  type ExchangeSelection,
  type FactionId,
  type GameView,
  type Lang,
  type RoleId,
  STEAL_LIMIT,
} from "../../../shared/engine";
import { startHeartbeat, stopHeartbeat } from "../../audio/audio";
import { m } from "../../../paraglide/messages";

export function selectKeptRoles(indices: number[], pool: { key: number; role: RoleId }[], expectedCount: number): RoleId[] | null {
  const roles = indices.map((key) => pool.find((card) => card.key === key)?.role).filter((role): role is RoleId => Boolean(role));
  return roles.length === expectedCount ? roles : null;
}

export type HiddenCard = { index: number; role: RoleId; faceUp: boolean };

export type TurnAvailableAction = (typeof ACTIONS)[number];

export function getActionCost(actionId: ActionId): number {
  if (actionId === "coup") return 7;
  if (actionId === "assassinate") return 3;
  if (actionId === "convertOther") return 2;
  return actionId === "convertSelf" ? 1 : 0;
}

export function deriveTurnActions(game: GameView, viewerId: string, handFaction: FactionId | null | undefined, handCoins: number, isMyAction: boolean, selectedAction: ActionId, selectedTarget: string) {
  const aliveFactions = new Set(game.players.filter((player) => player.alive && player.faction).map((player) => player.faction));
  const availableActions = ACTIONS.filter((action) => !action.reformationOnly || game.reformation).map((action) =>
    action.id === "exchange" && game.reformation
      ? { ...action, role: "inquisitor" as RoleId, detail: m["turn.inquisitor_exchange_detail"]({}, { locale: "en" }), detailTh: m["turn.inquisitor_exchange_detail"]({}, { locale: "th" }) }
      : action,
  );
  const getActionTargets = (actionId: ActionId) => {
    const restrictFaction = game.reformation && aliveFactions.size > 1 && actionId !== "convertOther";
    return game.players.filter((player) => player.id !== viewerId && player.alive && (!restrictFaction || player.faction !== handFaction) &&
      (actionId !== "steal" || player.coins > 0));
  };
  const isActionUnavailable = (action: TurnAvailableAction) =>
    getActionCost(action.id) > handCoins || (handCoins >= 10 && isMyAction && action.id !== "coup") ||
    (action.kind.includes("target") && getActionTargets(action.id).length === 0);
  const defaultAction = availableActions.find((action) => !isActionUnavailable(action)) ?? availableActions[0];
  const forced = handCoins >= 10;
  const effectiveAction = forced && isMyAction
    ? availableActions.find((action) => action.id === "coup")!
    : availableActions.find((action) => action.id === selectedAction && !isActionUnavailable(action)) ?? defaultAction;
  const targetNeeded = effectiveAction.kind.includes("target");
  const rivals = targetNeeded ? getActionTargets(effectiveAction.id) : [];
  const validTarget = rivals.some((player) => player.id === selectedTarget) ? selectedTarget : "";
  return { availableActions, getActionCost, isActionUnavailable, effectiveAction, targetNeeded, rivals, validTarget, forced };
}

export type IncomingThreat = { actionId: "steal" | "examine" | "assassinate"; actorId: string; coinsLost: number };

/** The declared action aimed at the viewer, while it can still be answered. Later questions are about something else. */
export function incomingThreat(game: GameView, viewerId: string): IncomingThreat | null {
  const pending = game.pending;
  if (!pending || pending.action.targetId !== viewerId) return null;
  const answering = (game.phase === "challenge" && game.challengeContext === "action") || game.phase === "block";
  const actionId = pending.action.id;
  if (!answering || (actionId !== "steal" && actionId !== "examine" && actionId !== "assassinate")) return null;
  const coins = game.players.find((player) => player.id === viewerId)?.coins ?? 0;
  return { actionId, actorId: pending.actorId, coinsLost: actionId === "steal" ? Math.min(STEAL_LIMIT, coins) : 0 };
}

export function threatTitle(game: GameView, viewerId: string): string | undefined {
  const threat = incomingThreat(game, viewerId);
  if (!threat) return undefined;
  const name = game.players.find((player) => player.id === threat.actorId)?.name ?? m["turn.they"]();
  if (threat.actionId === "steal") return m["turn.threat_steal"]({ name });
  return threat.actionId === "examine" ? m["turn.threat_examine"]({ name }) : m["turn.threat_assassinate"]({ name });
}

export function useTurnModel({ game, viewerId, lang, selectedAction, selectedTarget, muted }: {
  game: GameView;
  viewerId: string;
  lang: Lang;
  selectedAction: ActionId;
  selectedTarget: string;
  muted: boolean;
}) {
  const [keptPoolIndices, setKeptPoolIndices] = useState<number[]>([]);
  const [hasDrawnExchange, setHasDrawnExchange] = useState(false);
  const [revealedDraws, setRevealedDraws] = useState<Record<number, boolean>>({});
  const t = (key: string) => TEXT[lang][key] ?? TEXT.en[key] ?? key;
  const hand = game.players.find((player) => player.id === viewerId);
  const handCoins = hand?.coins ?? 0;
  const isMyAction = game.phase === "action" && game.currentPlayerId === viewerId;
  const actions = deriveTurnActions(game, viewerId, hand?.faction, handCoins, isMyAction, selectedAction, selectedTarget);
  const isAssassinateThreat = !isMyAction && (
    (game.pending?.action.id === "assassinate" && game.pending.action.targetId === viewerId) || game.loss?.reason === "assassinate"
  );
  const isCoupThreat = !isMyAction && game.loss?.reason === "coup";
  const threat = incomingThreat(game, viewerId);
  const actionClass = isAssassinateThreat ? "turn-modal--assassinate" : isCoupThreat ? "turn-modal--coup" : threat ? `turn-modal--${threat.actionId}` : "";
  // In Reformation the dialog takes the attacker's faction colour, whatever the action.
  const attackerFaction = threat && game.players.find((player) => player.id === threat.actorId)?.faction;
  const threatClass = attackerFaction ? `${actionClass} is-from-${attackerFaction}` : actionClass;

  useEffect(() => {
    if ((isAssassinateThreat || isCoupThreat) && !muted) {
      startHeartbeat(isAssassinateThreat, muted);
      return () => stopHeartbeat();
    }
    stopHeartbeat();
  }, [isAssassinateThreat, isCoupThreat, muted]);

  const pending = game.pending;
  const hiddenCards = (hand?.influence ?? []).filter((card): card is HiddenCard => !card.faceUp && Boolean(card.role));
  const blockRoles = new Set(pending?.blockRoles ?? []);

  return {
    keptPoolIndices, setKeptPoolIndices, hasDrawnExchange, setHasDrawnExchange, revealedDraws, setRevealedDraws,
    t, hand, handCoins, isMyAction, ...actions, threat, isAssassinateThreat, isCoupThreat, threatClass, pending,
    hiddenCards, blockRoles,
  };
}

export interface TurnResponsePanelProps {
  onInspectRole: (role: RoleId) => void;
  game: GameView;
  viewerId: string;
  lang: Lang;
  reduceMotion: boolean;
  muted: boolean;
  hiddenCards: HiddenCard[];
  t: (key: string) => string;
  onBlock: (choice: "block" | "allow", role?: RoleId) => void;
  onChallenge: (decision: "challenge" | "pass") => void;
  onEmbezzleResponse: (decision: "concede" | "show") => void;
  onProve: (decision: "prove" | "decline", slotIndex?: number) => void;
  onLoseInfluence: (slotIndex: number) => void;
  onExchange: (selection: ExchangeSelection | null) => void;
  onExamine: (decision: "forceSwap" | "keep") => void;
  keptPoolIndices: number[];
  setKeptPoolIndices: Dispatch<SetStateAction<number[]>>;
  hasDrawnExchange: boolean;
  setHasDrawnExchange: Dispatch<SetStateAction<boolean>>;
  revealedDraws: Record<number, boolean>;
  setRevealedDraws: Dispatch<SetStateAction<Record<number, boolean>>>;
}
