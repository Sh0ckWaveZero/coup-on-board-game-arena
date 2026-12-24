import { actionIcons, cardArt, cardBackArt, factionArt } from "../cardArt";
import { ChronicleBadge } from "./ChronicleBadge";
import { SunCoin } from "./SunCoin";
import { HouseCrest } from "./HouseCrest";
import { createContext, useContext, useEffect, useId, useRef, useState, type CSSProperties, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { AlignLeft, ArrowLeft, ArrowRight, BadgeCheck, Check, Crown, Drama, Eye, Info } from "lucide-react";
import {
  ACTIONS,
  ROLES,
  TEXT,
  type ActionId,
  type ExchangeSelection,
  type FactionId,
  type GameView,
  type Lang,
  roleCopiesCount,
  type RoleId,
  STEAL_LIMIT,
} from "../../shared/engine";
import { playCue, startHeartbeat, stopHeartbeat } from "../audio";
import { ModalDialog } from "./ModalDialog";
import { holoPointerLeave, holoPointerMove, RoleCard } from "./RoleCard";
import { TurnTimerBadge } from "./TurnCountdown";
import { factionColor, playerColor, roleColor } from "../theme";
import { m } from "../../paraglide/messages";

function selectKeptRoles(indices: number[], pool: { key: number; role: RoleId }[], expectedCount: number): RoleId[] | null {
  const roles = indices.map((key) => pool.find((card) => card.key === key)?.role).filter((role): role is RoleId => Boolean(role));
  return roles.length === expectedCount ? roles : null;
}

type HiddenCard = { index: number; role: RoleId; faceUp: boolean };
type TurnAvailableAction = (typeof ACTIONS)[number];

// Tile order in the 4 × 3 court-actions artwork.
const actionTiles: Record<ActionId, number> = {
  income: 0, foreignAid: 1, coup: 2, taxes: 3,
  assassinate: 4, steal: 5, exchange: 6, examine: 7,
  convertSelf: 8, convertOther: 9, embezzle: 10,
};

/** Exchange has its own picture in Reformation, where the Inquisitor does it. */
function actionTile(game: GameView, id: ActionId) {
  return id === "exchange" && game.reformation ? 11 : actionTiles[id];
}

function courtArtwork(tile: number) {
  return {
    backgroundImage: `url(${actionIcons})`,
    backgroundPosition: `${(tile % 4) * 100 / 3}% ${Math.floor(tile / 4) * 50}%`,
    backgroundSize: "400% 300%",
  };
}

function getActionCost(actionId: ActionId): number {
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

type IncomingThreat = { actionId: "steal" | "examine" | "assassinate"; actorId: string; coinsLost: number };

/** The declared action aimed at the viewer, while it can still be answered. Later questions are about something else. */
export function incomingThreat(game: GameView, viewerId: string): IncomingThreat | null {
  const pending = game.pending;
  if (!pending || pending.action.targetId !== viewerId) return null;
  const answering = (game.phase === "challenge" && game.challengeContext === "action") || game.phase === "block" || game.phase === "examineSelect";
  const actionId = pending.action.id;
  if (!answering || (actionId !== "steal" && actionId !== "examine" && actionId !== "assassinate")) return null;
  const coins = game.players.find((player) => player.id === viewerId)?.coins ?? 0;
  return { actionId, actorId: pending.actorId, coinsLost: actionId === "steal" ? Math.min(STEAL_LIMIT, coins) : 0 };
}

function threatTitle(game: GameView, viewerId: string): string | undefined {
  const threat = incomingThreat(game, viewerId);
  if (!threat) return undefined;
  const name = game.players.find((player) => player.id === threat.actorId)?.name ?? m["turn.they"]();
  if (threat.actionId === "steal") return m["turn.threat_steal"]({ name });
  return threat.actionId === "examine" ? m["turn.threat_examine"]({ name }) : m["turn.threat_assassinate"]({ name });
}

function useTurnModel({ game, viewerId, lang, selectedAction, selectedTarget, muted }: {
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
  const threatClass = isAssassinateThreat ? "turn-modal--assassinate" : isCoupThreat ? "turn-modal--coup" : threat ? `turn-modal--${threat.actionId}` : "";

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

interface ActionPanelProps {
  game: GameView;
  lang: Lang;
  forced: boolean;
  handCoins: number;
  availableActions: TurnAvailableAction[];
  effectiveAction: TurnAvailableAction;
  t: (key: string) => string;
  getActionCost: (actionId: ActionId) => number;
  isActionUnavailable: (action: TurnAvailableAction) => boolean;
  targetNeeded: boolean;
  hiddenCards: HiddenCard[];
  onSelectAction: (id: ActionId) => void;
  onOpenTargets: (id: ActionId) => void;
  onDeclare: (actionId: ActionId, targetId?: string) => void;
}

export function ActionPanel({ game, lang, forced, handCoins, availableActions, effectiveAction, t, getActionCost, isActionUnavailable, targetNeeded, hiddenCards, onSelectAction, onOpenTargets, onDeclare }: ActionPanelProps) {
  const { open: detailsOpen } = useContext(DetailsContext);
  const heading = useQuestionFocus("action");
  return (
            <section className="action-panel">
              <div className="action-panel__heading">
                <h2 ref={heading} tabIndex={-1}>{t("chooseAction")}</h2>
                <DetailsToggle />
                <span className="turn-stamp">{t("turn")} {String(game.turnNumber).padStart(2, "0")}</span>
              </div>
              {forced && (
                <div className="mandatory-banner">
                  <span className="court-warning" aria-hidden="true" style={courtArtwork(actionTiles.coup)} /> {t("mustCoup")}
                </div>
              )}
              <div className="action-grid">
                {availableActions.map((action) => {
                  const tile = actionTile(game, action.id);
                  const costs = getActionCost(action.id);
                  const unavailable = isActionUnavailable(action);
                  const selected = effectiveAction.id === action.id;
                  const actionColor = action.role ? roleColor(action.role) : "var(--action-plain)";
                  const hasRole = Boolean(action.role && hiddenCards.some((c) => c.role === action.role));
                  const quickStat =
                    action.id === "income"
                      ? "+1"
                      : action.id === "foreignAid"
                        ? "+2"
                        : action.id === "taxes"
                          ? "+3"
                          : action.id === "steal"
                            ? m["turn.stat_steal"]()
                            : action.id === "assassinate"
                              ? "-3"
                              : action.id === "coup"
                                ? "-7"
                                : action.id === "convertSelf"
                                  ? "-1"
                                  : action.id === "convertOther"
                                    ? "-2"
                                    : action.id === "embezzle"
                                      ? `+${game.treasuryReserve}`
                                      : action.id === "examine"
                                        ? m["turn.stat_look"]()
                                        : m["turn.stat_draw"]({ count: game.reformation ? 1 : 2 });
                  return (
                    <button
                      key={action.id}
                      type="button"
                      className={`action-card${selected ? " is-selected" : ""}${unavailable ? " is-unavailable" : ""}${hasRole ? " is-owned-role" : ""}`}
                      style={{ "--role-color": actionColor } as CSSProperties}
                      disabled={unavailable}
                      aria-pressed={selected}
                      onClick={() => action.kind.includes("target") ? onOpenTargets(action.id) : onSelectAction(action.id)}
                      title={lang === "th" ? action.detailTh : action.detail}
                      onDoubleClick={() => {
                        if (!unavailable && !action.kind.includes("target")) onDeclare(action.id);
                      }}
                    >
                      <span
                        aria-hidden="true"
                        className="action-seal"
                        style={{
                          "--role-color": actionColor,
                          ...courtArtwork(tile),
                        } as CSSProperties}
                      />
                      <span className="action-card__body">
                        <span className="action-card__title-row">
                          <strong>{lang === "th" ? action.nameTh : action.name}</strong>
                          <span className={`action-stat${costs > 0 ? " is-cost" : ""}`}>{quickStat}</span>
                        </span>
                        {detailsOpen && <small>{lang === "th" ? action.detailTh : action.detail}</small>}
                      </span>
                      {(action.role || action.id === "foreignAid" || action.id === "embezzle") && (
                        <span className="action-card__tag">
                          {action.role
                            ? <ClaimTag held={hasRole} roleName={ROLES[action.role].name} />
                            : action.id === "foreignAid" ? t("tagDukeBlock") : m["turn.tag_no_duke"]()}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="action-confirm">
                <div className="action-confirm__copy">
                  <span>
                    {effectiveAction.role
                      ? m["turn.confirm_claim_role"]({ role: ROLES[effectiveAction.role].name })
                      : effectiveAction.id === "embezzle"
                        ? m["turn.confirm_claim_no_duke"]()
                      : m["turn.confirm_selected_move"]()}
                  </span>
                  <strong>{lang === "th" ? effectiveAction.nameTh : effectiveAction.name}</strong>
                </div>

                <button
                  type="button"
                  className="button button--primary"
                  onClick={() => targetNeeded ? onOpenTargets(effectiveAction.id) : onDeclare(effectiveAction.id)}
                >
                  {targetNeeded ? t("target") : t("confirm")} <ArrowRight size={16} />
                </button>
              </div>
            </section>
  );
}

const targetAccents: Partial<Record<ActionId, string>> = {
  coup: "#efb968", assassinate: "#ed776b", steal: "#70bce5",
  examine: "#c498ef", convertOther: "#d99161",
};

export function TargetPanel({ game, lang, effectiveAction: action, rivals, validTarget, t, onBack, onSelectTarget, onDeclare }:
  Pick<ActionPanelProps, "game" | "lang" | "effectiveAction" | "t" | "onDeclare"> & {
    rivals: GameView["players"];
    validTarget: string;
    onSelectTarget: (id: string) => void;
    onBack: () => void;
  }) {
  const selected = rivals.find((rival) => rival.id === validTarget);
  const title = lang === "th" ? action.nameTh : action.name;
  // Steal takes up to STEAL_LIMIT coins, so a rival holding fewer gives up only what they have.
  const stealGain = (coins: number) => (action.id === "steal" ? Math.min(STEAL_LIMIT, coins) : null);
  const selectedGain = selected ? stealGain(selected.coins) : null;
  return (
    <section className="target-picker" style={{ "--target-accent": targetAccents[action.id] } as CSSProperties}>
      <div className="target-picker__nav">
        <button type="button" className="button button--quiet" onClick={onBack}>
          <ArrowLeft size={16} /> {m["turn.target_back"]()}
        </button>
        <span className="turn-stamp">{t("turn")} {String(game.turnNumber).padStart(2, "0")}</span>
      </div>
      <header className="target-picker__hero">
        <span aria-hidden="true" className="target-art" style={courtArtwork(actionTiles[action.id])} />
        <h2>{title}</h2>
        <p>{lang === "th" ? action.detailTh : action.detail}</p>
      </header>
      <h3 className="target-picker__label">{t("target")}</h3>
      <div className="target-pills" role="group" aria-label={t("target")}>
        {rivals.map((rival) => {
          const left = rival.influence.filter((card) => !card.faceUp).length;
          const picked = rival.id === validTarget;
          return (
            <button key={rival.id} type="button" className={`target-pill${picked ? " is-selected" : ""}`}
              style={{ "--player-color": playerColor(rival.crest) } as CSSProperties}
              aria-pressed={picked} onClick={() => onSelectTarget(rival.id)}>
              {picked && <Check className="target-check" size={18} aria-hidden="true" />}
              <HouseCrest crest={rival.crest} damaged={left < rival.influence.length} winner={false} />
              <strong>{rival.name} {rival.faction && <span className={`faction-dot faction-dot--${rival.faction}`} title={rival.faction} />}</strong>
              <small><SunCoin size={17} />{rival.coins} · {left} {t("cardsLeft")}</small>
              {action.id === "steal" && (
                <small className="target-pill__gain">
                  {stealGain(rival.coins) === 1 ? m["turn.target_steal_gain_one"]() : m["turn.target_steal_gain_many"]({ count: stealGain(rival.coins)! })}
                </small>
              )}
            </button>
          );
        })}
      </div>
      <footer className="target-picker__footer">
        <button type="button" className="button button--quiet" onClick={onBack}>{m["turn.target_cancel"]()}</button>
        <button type="button" className="button button--primary" disabled={!selected}
          onClick={() => selected && onDeclare(action.id, selected.id)}>
          {!selected ? t("target")
            : selectedGain === null ? m["turn.target_confirm"]({ action: title, name: selected.name })
            : selectedGain === 1 ? m["turn.target_steal_confirm_one"]({ name: selected.name })
            : m["turn.target_steal_confirm_many"]({ count: selectedGain, name: selected.name })}
          <ArrowRight size={16} />
        </button>
      </footer>
    </section>
  );
}

interface TurnResponsePanelProps {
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
  onExamineSelect: (slotIndex: number) => void;
  onExamine: (decision: "forceSwap" | "keep") => void;
  keptPoolIndices: number[];
  setKeptPoolIndices: Dispatch<SetStateAction<number[]>>;
  hasDrawnExchange: boolean;
  setHasDrawnExchange: Dispatch<SetStateAction<boolean>>;
  revealedDraws: Record<number, boolean>;
  setRevealedDraws: Dispatch<SetStateAction<Record<number, boolean>>>;
}

function TurnResponsePanel(props: TurnResponsePanelProps) {
  return (
    <div className="response-host response-host--modal">
      <BlockResponsePanel {...props} />
      <ChallengeResponsePanel {...props} />
      <EmbezzleResponsePanel {...props} />
      <ProveResponsePanel {...props} />
      <LoseInfluenceResponsePanel {...props} />
      <ExamineSelectResponsePanel {...props} />
      <ExamineResponsePanel {...props} />
      <ExchangeResponsePanel {...props} />
    </div>
  );
}


function PlayerName({ game, id }: { game: GameView; id: string }) {
  const player = game.players.find((item) => item.id === id);
  if (!player) return null;
  return <strong className="log-player" style={{ "--player-color": playerColor(player.crest) } as CSSProperties}>{player.name}</strong>;
}

/** Whether full explanations are shown. Off by default and remembered on this device. */
const DetailsContext = createContext({ open: false, toggle: () => {} });

function DetailsToggle() {
  const { open, toggle } = useContext(DetailsContext);
  return (
    <button type="button" className="details-toggle" aria-pressed={open} onClick={toggle}>
      <AlignLeft size={16} aria-hidden="true" /> {m["turn.details"]()}
    </button>
  );
}

/** Starts each new question on its heading, so it is read out and Tab goes on to the answers. */
function useQuestionFocus(question: string) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), [question]);
  return heading;
}

/** The frame every answer shares: who is involved, what happened, then the choices. */
function VerdictPanel({ game, playerId, tile, title, threat, line, detail, role, children }: {
  game: GameView;
  playerId?: string | null;
  tile?: number;
  title: ReactNode;
  /** Headline when the viewer is the target. It takes the heading, and the question moves down to the line. */
  threat?: string;
  /** What happened, under the heading. Leave out whatever the threat headline already says. */
  line?: ReactNode;
  detail?: string;
  role?: RoleId;
  children: ReactNode;
}) {
  const player = game.players.find((item) => item.id === playerId);
  const { open } = useContext(DetailsContext);
  const heading = useQuestionFocus(`${playerId ?? ""} ${typeof title === "string" ? title : ""}`);
  const lineId = useId();
  return (
    <section className="verdict-panel" style={role ? { "--role-color": roleColor(role) } as CSSProperties : undefined}>
      <header className="verdict-heading">
        {threat && player && game.pending
          ? <span className="verdict-heading__threat" aria-hidden="true">
              <span className="verdict-heading__art" style={courtArtwork(actionTile(game, game.pending.action.id))} />
              <HouseCrest crest={player.crest} damaged={player.influence.some((card) => card.faceUp)} winner={false} />
            </span>
          : tile !== undefined
          ? <span className="verdict-heading__art" aria-hidden="true" style={courtArtwork(tile)} />
          : player && <HouseCrest crest={player.crest} damaged={player.influence.some((card) => card.faceUp)} winner={false} />}
        <div>
          <h2 ref={heading} tabIndex={-1} aria-describedby={lineId}>{threat ?? title}</h2>
          {threat && <span className="verdict-target" aria-hidden="true">{m["turn.threat_target_you"]()}</span>}
        </div>
        <DetailsToggle />
      </header>
      <p className="verdict-line" id={lineId}>{line}{threat && <>{line && " · "}<strong className="verdict-question">{title}</strong></>}</p>
      {open && detail && <p className="verdict-detail">{detail}</p>}
      {children}
    </section>
  );
}

export function RolePortrait({ role, caption = ROLES[role].name, absent = false, held }: { role: RoleId; caption?: string; absent?: boolean; held?: boolean }) {
  return (
    <figure className={`verdict-portrait${absent ? " is-absent" : ""}`} style={{ "--role-color": roleColor(role) } as CSSProperties}>
      <div className="verdict-portrait__frame">
        <img src={cardArt(role)} alt="" />
        <figcaption>{caption}</figcaption>
      </div>
      {held !== undefined && <ClaimTag held={held} roleName={caption} />}
    </figure>
  );
}

/** Whether the viewer really holds the role a claim would name, or would be bluffing. Only the viewer's own hand decides it. */
function ClaimTag({ held, roleName }: { held: boolean; roleName: string }) {
  return <ClaimStatusLockup held={held} roleName={roleName} />;
}

function ClaimStatusLockup({ held, roleName, result = false, labelOverride }: { held: boolean; roleName: string; result?: boolean; labelOverride?: string }) {
  const [open, setOpen] = useState(false);
  const label = labelOverride ?? (held ? m["turn.claim_held"]() : m["turn.claim_bluff"]());
  const Icon = held ? BadgeCheck : Drama;
  return (
    <span className={`claim-status-lockup${result ? " is-result" : ""}${open ? " is-open" : ""}`}>
      <button
        type="button"
        className={`claim-status-mark${held ? " is-held" : " is-bluff"}${result ? " is-result" : ""}`}
        aria-label={`${roleName}: ${label}`}
        aria-expanded={open}
        onClick={(event) => { event.stopPropagation(); setOpen((current) => !current); }}
        // On an action card a double-click declares the action, so the badge must keep it from reaching the card.
        onDoubleClick={(event) => event.stopPropagation()}
        onBlur={() => setOpen(false)}
      >
        <Icon size={result ? 26 : 20} strokeWidth={2} aria-hidden="true" />
      </button>
      <span className="claim-status-role">{roleName}</span>
      <span className="claim-status-mark__label" role="tooltip">{label}</span>
    </span>
  );
}

export const actionArt = (game: GameView, id: ActionId) => <span className="verdict-art" style={courtArtwork(actionTile(game, id))} />;
const emblem = (kind: string) => <ChronicleBadge kind={kind} line="" />;

/** The cracked crest of whoever loses a card. */
function LossCrest({ game, id }: { game: GameView; id: string }) {
  const player = game.players.find((item) => item.id === id);
  return player ? <HouseCrest crest={player.crest} damaged winner={false} /> : null;
}

/** One choice and what follows from it, in plain words. `detail` is the full sentence, shown on request. */
type Outcome = { label: string; art: ReactNode; result: string; detail: string; tone?: "win" | "loss" };

const youLose = (cards: number) => cards > 1 ? m["turn.you_lose_two"]() : m["turn.you_lose_one"]();

function VerdictOutcomes({ rows }: { rows: Outcome[] }) {
  const { open } = useContext(DetailsContext);
  return (
    <ul className="verdict-outcomes">
      {rows.map(({ label, art, result, detail, tone }, index) => (
        <li key={index} className={tone && `is-${tone}`}>
          <span className="verdict-outcomes__art" aria-hidden="true">{art}</span>
          <small>{label}</small>
          <strong>{result}</strong>
          {open && <p>{detail}</p>}
        </li>
      ))}
    </ul>
  );
}

type Answer = { icon: string; label: ReactNode; tone: "quiet" | "primary" | "secondary" | "danger"; disabled?: boolean; onClick: () => void };

/** The answers, always side by side at the bottom of the dialog. */
function VerdictActions({ answers }: { answers: Answer[] }) {
  return (
    <div className="verdict-footer" data-answers={answers.length}>
      {answers.map(({ icon, label, tone, disabled, onClick }, index) => (
        <button key={index} type="button" className={`button button--${tone}`} disabled={disabled} onClick={onClick}>
          <span className="verdict-footer__art">{emblem(icon)}</span>
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}

export function BlockResponsePanel({ game, viewerId, hiddenCards, t, onBlock }: TurnResponsePanelProps) {
  const pending = game.pending;
  if (game.phase !== "block" || !pending) return null;

  const actor = game.players.find((player) => player.id === pending.actorId);
  const name = actor?.name ?? "";
  const viewer = game.players.find((player) => player.id === viewerId);
  const { phrase, caught, allowed } = pending.action.id === "assassinate"
    ? { phrase: m["turn.block_assassinate"](), caught: m["turn.block_caught_assassinate"](), allowed: m["turn.block_allow_assassinate"]() }
    : pending.action.id === "steal"
      ? { phrase: m["turn.block_steal"](), caught: m["turn.block_caught"](), allowed: m["turn.block_allow_steal"]({ name, count: Math.min(2, viewer?.coins ?? 0) }) }
      : { phrase: m["turn.block_foreign_aid"](), caught: m["turn.block_caught"](), allowed: m["turn.block_allow_foreign_aid"]({ name }) };

  // A caught Contessa bluff costs a card, and the Assassination then takes another.
  const caughtLoss = pending.action.id === "assassinate" ? Math.min(2, hiddenCards.length) : 1;
  const claims = pending.blockRoles.map((role) => ({ role, held: hiddenCards.some((card) => card.role === role) }));
  const real = claims.filter((claim) => claim.held);
  const bluffs = claims.filter((claim) => !claim.held);
  const blockLabel = (group: typeof claims) => m["turn.block_with"]({ role: group.map(({ role }) => ROLES[role].name).join(" / ") });
  const stolen = Math.min(2, viewer?.coins ?? 0);
  const threat = threatTitle(game, viewerId);
  const allowOutcome: Outcome = {
    label: t("allow"),
    art: actionArt(game, pending.action.id),
    detail: allowed,
    ...(pending.action.id === "foreignAid"
      ? { result: m["turn.they_gain_two"]({ name }) }
      : pending.action.id === "assassinate"
        ? { result: youLose(1), tone: "loss" }
        : stolen > 0
          ? { result: m["turn.you_lose_coins"]({ count: stolen }), tone: "loss" }
          : { result: m["turn.no_coins_to_lose"]() }),
  };
  return (
    <VerdictPanel game={game} playerId={pending.actorId} title={t("blockOptions")} threat={threat}
      line={!threat && <><PlayerName game={game} id={pending.actorId} /> {m["turn.block_trying_to"]()} <strong className="log-action">{phrase}</strong></>}>
      <div className="verdict-layout">
        <div className="verdict-hand">
          {claims.map(({ role, held }) => <RolePortrait key={role} role={role} held={held} />)}
        </div>
        <VerdictOutcomes rows={[
          allowOutcome,
          ...(real.length > 0 ? [{ label: blockLabel(real), art: emblem("proof"), result: m["turn.block_real_result"](), detail: m["turn.block_proven"](), tone: "win" } satisfies Outcome] : []),
          ...(bluffs.length > 0 ? [{ label: blockLabel(bluffs), art: <LossCrest game={game} id={viewerId} />, result: caughtLoss > 1 ? m["turn.block_bluff_result_two"]() : m["turn.block_bluff_result"](), detail: caught, tone: "loss" } satisfies Outcome] : []),
        ]} />
      </div>
      <VerdictActions answers={[
        { icon: "quiet", label: t("allow"), tone: "quiet", onClick: () => onBlock("allow") },
        ...claims.map(({ role, held }): Answer => ({
          icon: "block", label: m["turn.block_with"]({ role: ROLES[role].name }), tone: held ? "primary" : "secondary", onClick: () => onBlock("block", role),
        })),
      ]} />
    </VerdictPanel>
  );
}

/** How many copies of the claimed role the viewer can already account for. */
function claimEvidence(game: GameView, hiddenCards: TurnResponsePanelProps["hiddenCards"], role: RoleId) {
  const total = roleCopiesCount(game.players.length);
  const revealed = game.players.flatMap((player) => player.influence).filter((card) => card.faceUp && card.role === role).length;
  const mine = hiddenCards.filter((card) => card.role === role).length;
  const cards = Array.from({ length: total }, (_, index) => index < revealed ? "revealed" : index < revealed + mine ? "mine" : "unseen");
  const seen = Math.min(total, revealed + mine);
  const detail = m["turn.evidence_detail"]({ role: ROLES[role].name, total, revealed, mine });
  return seen === total
    ? { cards, detail, certain: true, text: m["turn.evidence_all"]() }
    : { cards, detail, certain: false, text: m["turn.evidence_seen"]({ seen, total }) };
}

export function ChallengeResponsePanel({ game, viewerId, hiddenCards, t, onChallenge }: TurnResponsePanelProps) {
  const pending = game.pending;
  const role = game.challengeRole;
  if (game.phase !== "challenge" || !pending || !role) return null;

  const isBlock = game.challengeContext === "block";
  const isEmbezzle = game.challengeContext === "embezzle";
  const claimantId = (isBlock ? pending.blockerId : pending.actorId) ?? "";
  const name = game.players.find((player) => player.id === claimantId)?.name ?? m["turn.they"]();
  const actor = game.players.find((player) => player.id === pending.actorId);
  const targetId = pending.action.targetId ?? "";
  const target = targetId === viewerId ? <strong className="log-player">{m["turn.you"]()}</strong> : <PlayerName game={game} id={targetId} />;
  const actId = pending.action.id;
  const roleName = ROLES[role].name;
  const threat = threatTitle(game, viewerId);
  const evidence = isEmbezzle ? null : claimEvidence(game, hiddenCards, role);
  const actorOwner = actor?.id === viewerId ? m["turn.owner_yours"]() : m["turn.owner_player"]({ name: actor?.name ?? "" });
  const blockAfter = m["turn.challenge_block_after"]({ owner: actorOwner });
  const examineMid = m["turn.challenge_examine_mid"]();
  const taxesPrefix = m["turn.challenge_taxes_prefix"]();

  const blockActionName = actId === "foreignAid"
    ? m["turn.challenge_block_foreign_aid"]()
    : actId === "assassinate"
      ? m["turn.challenge_block_assassinate"]()
      : m["turn.challenge_block_steal"]();
  const actionPhrase = isBlock
    ? <>{m["turn.challenge_block_before"]({ owner: actorOwner })} <strong className="log-action">{blockActionName}</strong>{blockAfter && <> {blockAfter}</>}</>
    : actId === "steal"
      ? <><strong className="log-action">{m["turn.challenge_steal"]()}</strong> {m["turn.challenge_from"]()} {target}</>
      : actId === "assassinate"
        ? <><strong className="log-action">{m["turn.challenge_assassinate"]()}</strong> {target}</>
        : actId === "examine"
          ? <><strong className="log-action">{m["turn.challenge_examine"]()}</strong> {examineMid && <>{examineMid} </>}{target}{m["turn.challenge_examine_tail"]()}</>
          : actId === "taxes"
            ? <>{taxesPrefix && <>{taxesPrefix} </>}<strong className="log-action">{m["turn.challenge_taxes"]()}</strong></>
            : <strong className="log-action">{m["turn.challenge_exchange"]()}</strong>;

  return (
    <VerdictPanel game={game} playerId={claimantId} role={role} detail={[evidence?.detail, m["turn.challenge_pass_result"]()].filter(Boolean).join(" ")}
      title={isEmbezzle ? m["turn.challenge_embezzle_title"]() : isBlock ? m["turn.challenge_block_title"]() : m["turn.challenge_title"]()}
      threat={threat}
      line={<>
        <PlayerName game={game} id={claimantId} />{" "}
        {isEmbezzle
          ? m["turn.challenge_embezzle_claim"]({ count: game.treasuryReserve })
          : <>{m["turn.challenge_claims"]()} <span className="log-role">{roleName}</span>{!threat && <> {m["turn.challenge_to"]()} {actionPhrase}</>}</>}
      </>}>
      <div className="verdict-layout">
        <RolePortrait role={role} caption={isEmbezzle ? m["turn.challenge_no_duke"]() : roleName} absent={isEmbezzle}
          held={evidence?.certain ? false : undefined} />
        {evidence && (
          <div className={`verdict-evidence${evidence.certain ? " is-certain" : ""}`}>
            <div className="verdict-evidence__cards" aria-hidden="true">
              {evidence.cards.map((kind, index) => (
                <img key={index} className={`is-${kind}`} src={kind === "unseen" ? cardBackArt : cardArt(role)} alt="" />
              ))}
            </div>
            <p>{evidence.text}</p>
          </div>
        )}
        <VerdictOutcomes rows={[
          {
            label: isEmbezzle ? m["turn.short_has_duke"]({ name }) : m["turn.short_if_bluff"]({ name }),
            art: <LossCrest game={game} id={claimantId} />,
            result: m["turn.they_lose_one"]({ name }),
            detail: isEmbezzle ? m["turn.challenge_duke_result"]({ name }) : isBlock ? m["turn.challenge_bluff_block"]({ name }) : m["turn.challenge_bluff_action"]({ name }),
            tone: "win",
          },
          {
            label: isEmbezzle ? m["turn.short_no_duke"]({ name }) : m["turn.short_if_real"]({ name }),
            art: <LossCrest game={game} id={viewerId} />,
            result: youLose(1),
            detail: isEmbezzle ? m["turn.challenge_no_duke_result"]({ name }) : m["turn.challenge_true_result"](),
            tone: "loss",
          },
        ]} />
      </div>
      <VerdictActions answers={[
        { icon: "quiet", label: t("pass"), tone: "quiet", onClick: () => onChallenge("pass") },
        { icon: "challenge", label: t("challenge"), tone: "danger", onClick: () => onChallenge("challenge") },
      ]} />
    </VerdictPanel>
  );
}

function EmbezzleResponsePanel({ game, viewerId, hiddenCards, onEmbezzleResponse }: TurnResponsePanelProps) {
  const challenge = game.currentChallenge;
  if (game.phase !== "embezzleResponse" || challenge?.context !== "embezzle" || challenge.claimantId !== viewerId) return null;

  const name = game.players.find((player) => player.id === challenge.challengerId)?.name ?? "";
  return (
    <VerdictPanel game={game} playerId={challenge.challengerId} title={m["turn.embezzle_kicker"]()}
      line={<><PlayerName game={game} id={challenge.challengerId} /> {m["turn.embezzle_challenged"]()}</>}>
      <div className="claim-status-result">
        <ClaimStatusLockup held roleName={m["turn.challenge_no_duke"]()} labelOverride={m["turn.claim_true"]()} result />
      </div>
      <div className="verdict-layout">
        <div className="verdict-hand">
          {hiddenCards.map((card) => <RolePortrait key={card.index} role={card.role} />)}
        </div>
        <VerdictOutcomes rows={[
          { label: m["turn.embezzle_concede"](), art: <LossCrest game={game} id={viewerId} />, result: youLose(1), detail: m["turn.embezzle_concede_result"](), tone: "loss" },
          { label: m["turn.embezzle_show"](), art: <LossCrest game={game} id={challenge.challengerId} />, result: m["turn.they_lose_one"]({ name }), detail: `${m["turn.embezzle_show_result"]({ name, count: game.treasuryReserve })} ${m["turn.embezzle_redraw"]()}`, tone: "win" },
        ]} />
      </div>
      <VerdictActions answers={[
        { icon: "quiet", label: m["turn.embezzle_concede"](), tone: "quiet", onClick: () => onEmbezzleResponse("concede") },
        { icon: "proof", label: m["turn.embezzle_show"](), tone: "primary", onClick: () => onEmbezzleResponse("show") },
      ]} />
    </VerdictPanel>
  );
}

function ProveResponsePanel({ game, viewerId, hiddenCards, t, onProve }: TurnResponsePanelProps) {
  const challenge = game.currentChallenge;
  if (game.phase !== "prove" || !challenge) return null;

  const { role, challengerId } = challenge;
  const challengerName = game.players.find((player) => player.id === challengerId)?.name ?? "";
  const matching = hiddenCards.filter((card) => card.role === role);
  const name = ROLES[role].name;
  const failedContessa = challenge.context === "block" && game.pending?.action.id === "assassinate";

  return (
    <VerdictPanel game={game} playerId={challengerId} role={role} title={t("revealProofTitle")}
      line={<><PlayerName game={game} id={challengerId} /> {m["turn.proof_challenge"]({ role: name })}</>}>
      <div className="verdict-layout">
        <RolePortrait role={role} held={matching.length > 0} />
        <VerdictOutcomes rows={[
          { label: t("decline"), art: <LossCrest game={game} id={viewerId} />, result: youLose(failedContessa ? hiddenCards.length : 1), detail: failedContessa ? m["turn.proof_decline_assassinate"]() : m["turn.proof_decline"](), tone: "loss" },
          ...(matching.length > 0 ? [{ label: m["turn.proof_show"]({ role: name }), art: <LossCrest game={game} id={challengerId} />, result: m["turn.they_lose_one"]({ name: challengerName }), detail: `${m["turn.proof_loss"]({ name: challengerName })} ${m["turn.proof_draw"]()}`, tone: "win" } satisfies Outcome] : []),
        ]} />
      </div>
      <VerdictActions answers={[
        { icon: "quiet", label: t("decline"), tone: "quiet", onClick: () => onProve("decline") },
        ...matching.map((card): Answer => ({
          icon: "proof",
          label: `${m["turn.proof_show"]({ role: name })}${matching.length > 1 ? ` · ${m["turn.proof_slot"]({ slot: card.index + 1 })}` : ""}`,
          tone: "primary",
          onClick: () => onProve("prove", card.index),
        })),
      ]} />
    </VerdictPanel>
  );
}

/** Tapping a card here picks it, so what the card does sits behind its own button. */
function InspectableChoice({ role, inspectable = true, onInspectRole, children }: {
  role: RoleId;
  inspectable?: boolean;
  onInspectRole: (role: RoleId) => void;
  children: ReactNode;
}) {
  return (
    <div className="choice-slot">
      {children}
      {inspectable && (
        <button type="button" className="choice-slot__info" aria-label={m["role_card.inspect"]({ role: ROLES[role].name })} onClick={() => onInspectRole(role)}>
          <Info size={18} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

function CardChoices({ cards, lang, reduceMotion, tone, label, onChoose, onInspectRole }: {
  cards: HiddenCard[];
  lang: Lang;
  reduceMotion: boolean;
  tone: "danger" | "primary";
  label: (role: string) => string;
  onChoose: (slotIndex: number) => void;
  onInspectRole: (role: RoleId) => void;
}) {
  return (
    <div className="verdict-cards">
      {cards.map((card) => (
        <InspectableChoice key={card.index} role={card.role} onInspectRole={onInspectRole}>
          <button type="button" className="proof-choice" onClick={() => onChoose(card.index)}>
            <RoleCard role={card.role} lang={lang} compact showAbility={false} reduceMotion={reduceMotion} />
            <span className={`button button--${tone}`}>{label(ROLES[card.role].name)}</span>
          </button>
        </InspectableChoice>
      ))}
    </div>
  );
}

/** Who cost the viewer this card. Losing to one's own Embezzle claim has no culprit the view still names. */
function lossCulprit(game: GameView): string | null {
  const loss = game.loss;
  if (loss?.reason) return loss.actorId;
  if (loss?.outcome === "claimantLost") return loss.challengerId ?? null;
  if (loss?.outcome !== "challengerLost") return null;
  return (loss.context === "block" ? game.pending?.blockerId : loss.actorId) ?? null;
}

function LoseInfluenceResponsePanel({ game, viewerId, lang, reduceMotion, hiddenCards, onLoseInfluence, onInspectRole }: TurnResponsePanelProps) {
  if (game.phase !== "loseInfluence") return null;

  const loss = game.loss;
  const actorName = game.players.find((player) => player.id === loss?.actorId)?.name ?? m["turn.rival"]();
  const embezzle = loss?.context === "embezzle";
  const caughtRole = loss?.outcome === "claimantLost" && !hiddenCards.some((card) => card.role === loss.role) ? loss.role : undefined;
  const embezzleBluff = loss?.context === "embezzle" && loss.outcome === "embezzleHasDuke";
  const embezzleTrue = loss?.context === "embezzle" && (loss.outcome === "challengerLost" || loss.outcome === "embezzleConceded");
  const challengerName = game.players.find((player) => player.id === loss?.challengerId)?.name ?? m["turn.rival"]();
  const title = loss?.reason === "coup"
    ? m["turn.loss_coup"]({ name: actorName })
    : loss?.reason === "assassinate"
      ? m["turn.loss_assassinate"]({ name: actorName })
      : loss?.outcome === "embezzleHasDuke"
        ? m["turn.loss_embezzle_has_duke"]()
        : loss?.outcome === "embezzleConceded"
          ? m["turn.loss_embezzle_conceded"]()
          : loss?.outcome === "challengerLost"
            ? embezzle ? m["turn.loss_embezzle_challenger_lost"]() : m["turn.loss_challenger_lost"]()
            : loss?.outcome === "claimantLost"
              ? caughtRole ? m["turn.loss_caught"]({ name: challengerName, role: ROLES[caughtRole].name }) : m["turn.loss_claimant_lost"]()
              : m["turn.loss_default"]();
  const lastCard = hiddenCards.length === 1;
  const assassinationContinues = loss?.outcome === "claimantLost" && loss.context === "block" && game.pending?.action.id === "assassinate";
  const provenClaim = loss?.outcome === "challengerLost" && loss.context !== "embezzle";
  const caughtBluff = loss?.outcome === "claimantLost" && loss.context !== "embezzle";

  return (
    <VerdictPanel game={game} playerId={lossCulprit(game) ?? viewerId} title={title} line={lastCard ? m["turn.loss_last"]() : m["turn.loss_sub"]()}
      detail={lastCard ? m["turn.loss_eliminated"]() : m["turn.loss_detail"]()}>
      {(provenClaim || caughtBluff || embezzleBluff || embezzleTrue) && (
        <div className="claim-status-result">
          <ClaimStatusLockup
            held={provenClaim || embezzleTrue}
            roleName={loss?.context === "embezzle" ? m["turn.challenge_no_duke"]() : loss?.role ? ROLES[loss.role].name : ""}
            labelOverride={loss?.context === "embezzle" ? embezzleBluff ? m["turn.claim_bluff"]() : m["turn.claim_true"]() : undefined}
            result
          />
        </div>
      )}
      <CardChoices cards={hiddenCards} lang={lang} reduceMotion={reduceMotion} tone="danger"
        label={(role) => m["turn.loss_discard"]({ role })} onChoose={onLoseInfluence} onInspectRole={onInspectRole} />
      {assassinationContinues && !lastCard && <p className="verdict-note is-loss">{m["turn.loss_assassination_continues"]()}</p>}
    </VerdictPanel>
  );
}

function ExamineSelectResponsePanel({ game, viewerId, lang, reduceMotion, hiddenCards, onExamineSelect, onInspectRole }: TurnResponsePanelProps) {
  const pending = game.pending;
  if (game.phase !== "examineSelect" || pending?.examine?.targetId !== viewerId) return null;
  return (
    <VerdictPanel game={game} playerId={pending.actorId} title={m["turn.examine_select_kicker"]()} threat={threatTitle(game, viewerId)} detail={m["turn.examine_select_hint"]()}
      line={<><PlayerName game={game} id={pending.actorId} /> {m["turn.examine_select_title"]()}</>}>
      <CardChoices cards={hiddenCards} lang={lang} reduceMotion={reduceMotion} tone="primary"
        label={(role) => m["turn.examine_select_show"]({ role })} onChoose={onExamineSelect} onInspectRole={onInspectRole} />
    </VerdictPanel>
  );
}

function ExamineResponsePanel({ game, onExamine }: TurnResponsePanelProps) {
  const examine = game.pending?.examine;
  if (game.phase !== "examine" || !examine?.role) return null;

  const name = game.players.find((player) => player.id === examine.targetId)?.name ?? "";
  return (
    <VerdictPanel game={game} playerId={examine.targetId} role={examine.role} title={m["turn.examine_kicker"]()} detail={m["turn.examine_detail"]({ name })}
      line={<><PlayerName game={game} id={examine.targetId} /> {m["turn.examine_title"]({ role: ROLES[examine.role].name })}</>}>
      <div className="verdict-layout">
        <RolePortrait role={examine.role} />
      </div>
      <VerdictActions answers={[
        { icon: "quiet", label: m["turn.examine_keep"](), tone: "quiet", onClick: () => onExamine("keep") },
        { icon: "choose", label: m["turn.examine_force_swap"](), tone: "primary", onClick: () => onExamine("forceSwap") },
      ]} />
    </VerdictPanel>
  );
}

function ExchangeResponsePanel({ game, onInspectRole, lang, reduceMotion, muted, hiddenCards, t, onExchange, keptPoolIndices, setKeptPoolIndices, hasDrawnExchange, setHasDrawnExchange, revealedDraws, setRevealedDraws }: TurnResponsePanelProps) {
  const pending = game.pending;
  // The drawn cards wait face down until tapped. Decode their portraits up front, so the art is
  // there on the first frame a card turns face up instead of popping in a few frames late.
  useEffect(() => {
    for (const image of document.querySelectorAll<HTMLImageElement>(".exchange-flip__face--front .role-card__portrait")) {
      void image.decode?.().catch(() => {});
    }
  }, [hasDrawnExchange]);
  return (
    <>
{game.phase === "exchange" && pending?.draw && (() => {
                const needCount = hiddenCards.length;
                const drawCount = pending.draw.length;
                const poolCards: { key: number; role: RoleId; isDrawn: boolean; drawIdx?: number }[] = [
                  ...hiddenCards.map((c, i) => ({ key: i, role: c.role, isDrawn: false })),
                  ...pending.draw.map((role, i) => ({ key: hiddenCards.length + i, role, isDrawn: true, drawIdx: i })),
                ];
                const keptPoolSet = new Set(keptPoolIndices);
                const allDrawsFlipped = pending.draw.every((_, i) => revealedDraws[i]);
                const toggleKeep = (poolKey: number) => {
                  setKeptPoolIndices((cur) => {
                    if (cur.includes(poolKey)) return cur.filter((k) => k !== poolKey);
                    if (cur.length >= needCount) return [...cur.slice(1), poolKey];
                    return [...cur, poolKey];
                  });
                };
                return (
                  <VerdictPanel
                    game={game}
                    tile={game.reformation ? 11 : actionTiles.exchange}
                    detail={m["turn.exchange_detail"]()}
                    title={hasDrawnExchange
                        ? (drawCount === 1 ? m["turn.exchange_drew_one"]({ count: drawCount }) : m["turn.exchange_drew_other"]({ count: drawCount }))
                        : (drawCount === 1 ? m["turn.exchange_draw_title_one"]({ count: drawCount }) : m["turn.exchange_draw_title_other"]({ count: drawCount }))}
                    line={!hasDrawnExchange
                          ? (drawCount === 1 ? m["turn.exchange_draw_hint_one"]({ count: drawCount }) : m["turn.exchange_draw_hint_other"]({ count: drawCount }))
                          : !allDrawsFlipped
                            ? (drawCount === 1 ? m["turn.exchange_flip_hint_one"]() : m["turn.exchange_flip_hint_other"]({ count: drawCount }))
                            : m["turn.exchange_pick_hint"]({ need: needCount })}
                  >
                    {!hasDrawnExchange ? (
                      <div className="deck-draw-stage">
                        <button
                          type="button"
                          className="deck-draw-stack holo-card"
                          data-no-tap
                          onPointerMove={(e) => holoPointerMove(e, reduceMotion)}
                          onPointerLeave={holoPointerLeave}
                          onClick={() => {
                            playCue("shuffle", muted);
                            setHasDrawnExchange(true);
                          }}
                        >
                          <span className="deck-draw-stack__shadow" aria-hidden="true" />
                          <span className="deck-draw-stack__mid" aria-hidden="true" />
                          <span className="deck-draw-stack__top">
                            <span className="holo-sheen" aria-hidden="true" />
                            <span className="holo-glare" aria-hidden="true" />
                            <span className="deck-back-card__crest"><Crown size={24} /></span>
                            <strong>{drawCount === 1 ? m["turn.exchange_deck_draw_one"]({ count: drawCount }) : m["turn.exchange_deck_draw_other"]({ count: drawCount })}</strong>
                          </span>
                        </button>
                      </div>
                    ) : (
                      <div className="exchange-pool">
                        {poolCards.map((item) => {
                          const picked = keptPoolSet.has(item.key);
                          const label = picked
                            ? m["turn.exchange_keep"]({ role: ROLES[item.role].name })
                            : item.isDrawn
                              ? m["turn.exchange_new"]({ role: ROLES[item.role].name })
                              : m["turn.exchange_in_hand"]({ role: ROLES[item.role].name });
                          if (!item.isDrawn || item.drawIdx === undefined) {
                            return (
                              <InspectableChoice key={item.key} role={item.role} onInspectRole={onInspectRole}>
                                <button type="button" className={`proof-choice${picked ? " is-picked" : ""}`} aria-pressed={picked} disabled={!allDrawsFlipped} onClick={() => toggleKeep(item.key)}>
                                  <RoleCard role={item.role} lang={lang} compact showAbility={false} reduceMotion={reduceMotion} />
                                  <span>{label}</span>
                                </button>
                              </InspectableChoice>
                            );
                          }
                          // A drawn card is one rigid card with two faces: tapping turns it over in place,
                          // so its back and its face share the same box as the cards already in hand.
                          const drawIndex = item.drawIdx;
                          const revealed = Boolean(revealedDraws[drawIndex]);
                          return (
                            <InspectableChoice key={item.key} role={item.role} inspectable={revealed} onInspectRole={onInspectRole}>
                              <button
                                type="button"
                                className={`proof-choice exchange-draw${revealed ? " is-flipped" : ""}${picked ? " is-picked" : ""}`}
                                data-no-tap={revealed ? undefined : true}
                                aria-pressed={revealed ? picked : undefined}
                                // Not `disabled`: that would throw away the keyboard focus the moment the card turns over.
                                aria-disabled={revealed && !allDrawsFlipped}
                                onClick={() => {
                                  if (revealed) {
                                    if (allDrawsFlipped) toggleKeep(item.key);
                                    return;
                                  }
                                  playCue("reveal", muted);
                                  setRevealedDraws((prev) => ({ ...prev, [drawIndex]: true }));
                                }}
                              >
                                <span className="exchange-flip">
                                  <span className="exchange-flip__inner">
                                    <span className="exchange-flip__face exchange-flip__face--back" aria-hidden={revealed}>
                                      <span
                                        className="deck-back-card deck-back-card--inline holo-card"
                                        onPointerMove={(e) => holoPointerMove(e, reduceMotion || revealed)}
                                        onPointerLeave={holoPointerLeave}
                                      >
                                        <span className="holo-sheen" aria-hidden="true" />
                                        <span className="holo-glare" aria-hidden="true" />
                                        <span className="deck-back-card__crest"><Crown size={20} /></span>
                                        <span className="deck-back-card__label">{m["turn.exchange_tap_to_flip"]()}</span>
                                      </span>
                                      <span className="exchange-flip__foot" aria-hidden="true" />
                                    </span>
                                    <span className="exchange-flip__face exchange-flip__face--front" aria-hidden={!revealed}>
                                      <RoleCard role={item.role} lang={lang} compact showAbility={false} reduceMotion={reduceMotion} />
                                    </span>
                                  </span>
                                </span>
                                <span className="exchange-tag">
                                  <span className="exchange-tag__back" aria-hidden={revealed}>{m["turn.exchange_drawn_tag"]()}</span>
                                  <span className="exchange-tag__front" aria-hidden={!revealed}>{label}</span>
                                </span>
                              </button>
                            </InspectableChoice>
                          );
                        })}
                      </div>
                    )}
                    <VerdictActions answers={[
                      { icon: "quiet", label: t("keepCurrent"), tone: "quiet", onClick: () => onExchange(null) },
                      {
                        icon: "choose",
                        label: `${t("finishSwap")} (${keptPoolIndices.length}/${needCount})`,
                        tone: "primary",
                        disabled: !hasDrawnExchange || !allDrawsFlipped || keptPoolIndices.length !== needCount,
                        onClick: () => {
                          const keepRoles = selectKeptRoles(keptPoolIndices, poolCards, needCount);
                          if (keepRoles) onExchange({ keepRoles });
                        },
                      },
                    ]} />
                  </VerdictPanel>
                );
              })()}
    </>
  );
}

type TurnInfluence = { index: number; role: RoleId; faceUp: boolean };

function TurnHeader({ game, hand, handCoins, isMyAction, effectiveAction, blockRoles, t, turnDeadline, onMinimize, onInspectRole, isAssassinateThreat, threat }: {
  game: GameView;
  hand?: GameView["players"][number];
  handCoins: number;
  isMyAction: boolean;
  effectiveAction: TurnAvailableAction;
  blockRoles: Set<RoleId>;
  t: (key: string) => string;
  turnDeadline: number | null;
  onMinimize: () => void;
  onInspectRole: (role: RoleId) => void;
  isAssassinateThreat: boolean;
  threat: IncomingThreat | null;
}) {
  const influences = (hand?.influence ?? []).filter((card): card is TurnInfluence => Boolean(card.role));
  const coinsLost = threat?.coinsLost ?? 0;
  const cardsAtRisk = threat?.actionId === "examine";
  return (
    <>
      {isAssassinateThreat && <div className="turn-modal__slash" aria-hidden="true" />}
      {threat && !isAssassinateThreat && <div className="turn-modal__glow" aria-hidden="true" />}
      <div className="turn-modal__bar">
        <div className="turn-modal__summary">
          {coinsLost > 0 ? (
            <span className="hand-coins is-at-risk" role="img" aria-label={m["turn.threat_coins"]({ from: handCoins, to: handCoins - coinsLost })}>
              <SunCoin size={22} />
              {Array.from({ length: coinsLost }, (_, index) => <span key={index} className="hand-coins__tug"><SunCoin size={22} /></span>)}
              <b>{handCoins}</b><ArrowRight size={15} /><b className="hand-coins__after">{handCoins - coinsLost}</b>
            </span>
          ) : <span className="hand-coins"><SunCoin size={22} /><b>{handCoins}</b></span>}
          <div className="turn-modal__pills">
            {influences.map((card) => {
              const isMatching = !card.faceUp && (
                (isMyAction && effectiveAction.role === card.role) ||
                (game.phase === "block" && blockRoles.has(card.role)) ||
                (game.phase === "prove" && game.currentChallenge?.role === card.role)
              );
              return (
                <button
                  key={card.index}
                  type="button"
                  className={`turn-modal__pill${card.faceUp ? " is-revealed" : ""}${isMatching ? " is-matching" : ""}${cardsAtRisk && !card.faceUp ? " is-at-risk" : ""}`}
                  style={{ "--role-color": roleColor(card.role) } as CSSProperties}
                  onClick={() => onInspectRole(card.role)}
                  title={`${t("inspectCard")}: ${ROLES[card.role].name}`}
                >
                  <img className="turn-modal__thumb" src={cardArt(card.role)} alt="" aria-hidden="true" />
                  <span>{ROLES[card.role].name}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="turn-modal__bar-right">
          <TurnTimerBadge deadline={turnDeadline} />
          <button type="button" className="button button--quiet turn-modal__peek" onClick={onMinimize}><Eye size={15} /> {t("viewTable")}</button>
        </div>
      </div>
    </>
  );
}

function FactionChoice({ lang, reduceMotion, onChooseFaction }: { lang: Lang; reduceMotion: boolean; onChooseFaction: (faction: FactionId) => void }) {
  const heading = useQuestionFocus("faction");
  const card = (faction: FactionId, label: string, color: string, subLabel: string) => (
    <button
      type="button"
      className={`allegiance-choice-card allegiance-choice-card--${faction === "loyalist" ? "loyalist" : "reformist"} holo-card`}
      style={{ "--role-color": color } as CSSProperties}
      onPointerDown={(event) => holoPointerMove(event, reduceMotion)}
      onPointerMove={(event) => holoPointerMove(event, reduceMotion)}
      onPointerUp={holoPointerLeave}
      onPointerCancel={holoPointerLeave}
      onPointerLeave={holoPointerLeave}
      onClick={() => onChooseFaction(faction)}
    >
      <img src={factionArt(faction)} alt="" aria-hidden="true" draggable={false} />
      <span className="holo-sheen" aria-hidden="true" />
      <span className="holo-glare" aria-hidden="true" />
      <span className="allegiance-choice-card__caption">
        <span className="allegiance-choice-card__title">{label}</span>
        {subLabel && <small>{subLabel}</small>}
      </span>
    </button>
  );
  return (
    <section className="decision-panel decision-panel--stack decision-panel--allegiance">
      <div className="decision-copy">
        <span className="decision-kicker" style={{ color: "var(--kicker-gold)" }}>REFORMATION · ALLEGIANCE</span>
        <h2 ref={heading} tabIndex={-1}>{m["turn.faction_title"]()}</h2>
        <p>{m["turn.faction_hint"]()}</p>
      </div>
      <div className="decision-buttons allegiance-choice-grid">
        {card("loyalist", "Loyalist", factionColor("loyalist"), m["turn.faction_loyalist_sub"]())}
        {card("reformist", "Reformist", factionColor("reformist"), m["turn.faction_reformist_sub"]())}
      </div>
    </section>
  );
}

export function TurnModal({
  game,
  viewerId,
  lang,
  reduceMotion,
  selectedAction,
  selectedTarget,
  onSelectAction,
  onSelectTarget,
  onDeclare,
  onBlock,
  onChallenge,
  onEmbezzleResponse,
  onChooseFaction,
  onProve,
  onLoseInfluence,
  onExchange,
  onExamineSelect,
  onExamine,
  onMinimize,
  onInspectRole,
  turnDeadline = null,
  muted = false,
}: {
  game: GameView;
  viewerId: string;
  lang: Lang;
  reduceMotion: boolean;
  selectedAction: ActionId;
  selectedTarget: string;
  onSelectAction: (id: ActionId) => void;
  onSelectTarget: (id: string) => void;
  onDeclare: (actionId: ActionId, targetId?: string) => void;
  onBlock: (choice: "block" | "allow", role?: RoleId) => void;
  onChallenge: (decision: "challenge" | "pass") => void;
  onEmbezzleResponse: (decision: "concede" | "show") => void;
  onChooseFaction: (faction: FactionId) => void;
  onProve: (decision: "prove" | "decline", slotIndex?: number) => void;
  onLoseInfluence: (slotIndex: number) => void;
  onExchange: (selection: ExchangeSelection | null) => void;
  onExamineSelect: (slotIndex: number) => void;
  onExamine: (decision: "forceSwap" | "keep") => void;
  onMinimize: () => void;
  onInspectRole: (role: RoleId) => void;
  turnDeadline?: number | null;
  muted?: boolean;
}) {
  const {
    keptPoolIndices, setKeptPoolIndices, hasDrawnExchange, setHasDrawnExchange, revealedDraws, setRevealedDraws,
    t, hand, handCoins, isMyAction, forced, availableActions, getActionCost, isActionUnavailable,
    effectiveAction, targetNeeded, rivals, validTarget, threat, isAssassinateThreat, isCoupThreat, threatClass, pending,
    hiddenCards, blockRoles,
  } = useTurnModel({ game, viewerId, lang, selectedAction, selectedTarget, muted });

  const [targetStep, setTargetStep] = useState(Boolean(selectedTarget));
  const [detailsOpen, setDetailsOpen] = useState(() => localStorage.getItem("court-details") === "true");
  const toggleDetails = () => {
    localStorage.setItem("court-details", String(!detailsOpen));
    setDetailsOpen(!detailsOpen);
  };
  const picking = isMyAction && targetNeeded && targetStep;
  const body = useRef<HTMLDivElement>(null);
  const previousStep = useRef(picking);
  useEffect(() => {
    if (previousStep.current === picking) return;
    previousStep.current = picking;
    const panel = body.current;
    if (!panel) return;
    panel.scrollTop = 0;
    panel.querySelector<HTMLElement>(picking ? ".target-picker__nav button" : ".action-card.is-selected")?.focus();
  }, [picking]);

  function backToActions() {
    onSelectTarget("");
    setTargetStep(false);
  }

  return (
    <ModalDialog
      className={`turn-modal is-entering ${threatClass}`}
      label={picking ? t("target") : isMyAction ? t("chooseAction") : t("yourTurn")}
      backdrop={isAssassinateThreat || isCoupThreat ? "danger" : "default"}
      onDismiss={picking ? backToActions : undefined}
    >
        <TurnHeader
          game={game}
          hand={hand}
          handCoins={handCoins}
          isMyAction={isMyAction}
          effectiveAction={effectiveAction}
          blockRoles={blockRoles}
          t={t}
          turnDeadline={turnDeadline}
          onMinimize={onMinimize}
          onInspectRole={onInspectRole}
          isAssassinateThreat={isAssassinateThreat}
          threat={threat}
        />

        <DetailsContext value={{ open: detailsOpen, toggle: toggleDetails }}>
        <div className="turn-modal__body" ref={body}>
          {game.phase === "chooseFaction" && game.currentResponderId === viewerId ? (
            <FactionChoice lang={lang} reduceMotion={reduceMotion} onChooseFaction={onChooseFaction} />
          ) : picking ? (
            <TargetPanel game={game} lang={lang} effectiveAction={effectiveAction} rivals={rivals}
              validTarget={validTarget} t={t} onBack={backToActions}
              onSelectTarget={onSelectTarget} onDeclare={onDeclare} />
          ) : isMyAction ? (
            <ActionPanel
              game={game}
              lang={lang}
              forced={forced}
              handCoins={handCoins}
              availableActions={availableActions}
              effectiveAction={effectiveAction}
              t={t}
              getActionCost={getActionCost}
              isActionUnavailable={isActionUnavailable}
              targetNeeded={targetNeeded}
              hiddenCards={hiddenCards}
              onSelectAction={onSelectAction}
              onOpenTargets={(id) => {
                onSelectAction(id);
                setTargetStep(true);
              }}
              onDeclare={onDeclare}
            />
          ) : (
            <TurnResponsePanel
              game={game}
              onInspectRole={onInspectRole}
              viewerId={viewerId}
              lang={lang}
              reduceMotion={reduceMotion}
              muted={muted}
              hiddenCards={hiddenCards}
              t={t}
              onBlock={onBlock}
              onChallenge={onChallenge}
              onEmbezzleResponse={onEmbezzleResponse}
              onProve={onProve}
              onLoseInfluence={onLoseInfluence}
              onExchange={onExchange}
              onExamineSelect={onExamineSelect}
              onExamine={onExamine}
              keptPoolIndices={keptPoolIndices}
              setKeptPoolIndices={setKeptPoolIndices}
              hasDrawnExchange={hasDrawnExchange}
              setHasDrawnExchange={setHasDrawnExchange}
              revealedDraws={revealedDraws}
              setRevealedDraws={setRevealedDraws}
            />
          )}
        </div>
        </DetailsContext>
    </ModalDialog>
  );
}
