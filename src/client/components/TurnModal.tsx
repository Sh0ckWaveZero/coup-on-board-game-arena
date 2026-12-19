import { useEffect, useState, type CSSProperties } from "react";
import { ArrowRight, Crown, Eye, Zap } from "lucide-react";
import {
  ACTIONS,
  ROLES,
  TEXT,
  type ActionId,
  type ExchangeSelection,
  type FactionId,
  type GameView,
  type Lang,
  type RoleId,
} from "../../shared/engine";
import { playCue, startHeartbeat, stopHeartbeat } from "../audio";
import { Coin3D } from "./Coin3D";
import { holoPointerLeave, holoPointerMove, RoleCard, RoleInsignia } from "./RoleCard";
import { TurnTimerBadge } from "./TurnCountdown";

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
  const [keptPoolIndices, setKeptPoolIndices] = useState<number[]>([]);
  const [hasDrawnExchange, setHasDrawnExchange] = useState(false);
  const [revealedDraws, setRevealedDraws] = useState<Record<number, boolean>>({});

  useEffect(() => {
    if (game.phase === "exchange") {
      setKeptPoolIndices([]);
      setHasDrawnExchange(false);
      setRevealedDraws({});
    }
  }, [game.phase, game.turnNumber]);

  const t = (key: string) => TEXT[lang][key] ?? TEXT.en[key] ?? key;
  const hand = game.players.find((p) => p.id === viewerId);
  const handCoins = hand?.coins ?? 0;
  const isMyAction = game.phase === "action" && game.currentPlayerId === viewerId;
  const forced = handCoins >= 10;
  const aliveFactions = new Set(game.players.filter((p) => p.alive && p.faction).map((p) => p.faction));
  const availableActions = ACTIONS.filter((a) => !a.reformationOnly || game.reformation).map((a) =>
    a.id === "exchange" && game.reformation
      ? {
          ...a,
          role: "inquisitor" as RoleId,
          detail: "Claim the Inquisitor to draw 1 card and swap if desired.",
          detailTh: "อ้างว่าเป็น Inquisitor จั่ว 1 ใบ แล้วเลือกสลับหรือไม่ก็ได้",
        }
      : a,
  );
  const getActionTargets = (actionId: ActionId) => {
    const restrictFaction = game.reformation && aliveFactions.size > 1 && actionId !== "convertOther";
    return game.players.filter(
      (p) => p.id !== viewerId && p.alive && (!restrictFaction || p.faction !== hand?.faction),
    );
  };
  const getActionCost = (actionId: ActionId) =>
    actionId === "coup" ? 7
      : actionId === "assassinate" ? 3
        : actionId === "convertOther" ? 2
          : actionId === "convertSelf" ? 1
            : 0;
  const isActionUnavailable = (action: (typeof availableActions)[number]) =>
    getActionCost(action.id) > handCoins ||
    ((forced && isMyAction) && action.id !== "coup") ||
    (action.kind.includes("target") && getActionTargets(action.id).length === 0);
  const defaultAction = availableActions.find((action) => !isActionUnavailable(action)) ?? availableActions[0];
  const effectiveAction = forced && isMyAction
    ? availableActions.find((a) => a.id === "coup")!
    : availableActions.find((a) => a.id === selectedAction && !isActionUnavailable(a)) ?? defaultAction;
  const targetNeeded = effectiveAction.kind.includes("target");
  const rivals = targetNeeded ? getActionTargets(effectiveAction.id) : [];
  const validTarget = rivals.some((p) => p.id === selectedTarget)
    ? selectedTarget
    : rivals.length === 1
      ? rivals[0].id
      : "";

  const isAssassinateThreat = !isMyAction && (
    (game.pending?.action.id === "assassinate" && game.pending.action.targetId === viewerId) ||
    game.loss?.reason === "assassinate"
  );
  const isCoupThreat = !isMyAction && game.loss?.reason === "coup";
  const threatClass = isAssassinateThreat ? "turn-modal--assassinate" : isCoupThreat ? "turn-modal--coup" : "";

  useEffect(() => {
    if ((isAssassinateThreat || isCoupThreat) && !muted) {
      startHeartbeat(isAssassinateThreat, muted);
      return () => stopHeartbeat();
    }
    stopHeartbeat();
  }, [isAssassinateThreat, isCoupThreat, muted]);

  const pending = game.pending;
  const hiddenCards = (hand?.influence ?? []).filter((c): c is { index: number; role: RoleId; faceUp: boolean } => !c.faceUp && Boolean(c.role));
  const blockRoles = new Set(pending?.blockRoles ?? []);

  return (
    <div
      className={`turn-modal-backdrop is-entering${isAssassinateThreat || isCoupThreat ? " turn-modal-backdrop--danger" : ""}`}
      onClick={(e) => { if (e.target === e.currentTarget) onMinimize(); }}
    >
      <div className={`turn-modal is-entering ${threatClass}`} role="dialog" aria-modal="true" aria-label={isMyAction ? t("chooseAction") : t("yourTurn")}>
        {isAssassinateThreat && <div className="turn-modal__slash" aria-hidden="true" />}
        <div className="turn-modal__bar">
          <div className="turn-modal__summary">
            <span className="hand-coins">
              <Coin3D size={24} reduceMotion={reduceMotion} />
              <b>{handCoins}</b>
            </span>
            <div className="turn-modal__pills">
              {(hand?.influence ?? []).filter((c): c is { index: number; role: RoleId; faceUp: boolean } => Boolean(c.role)).map((c) => {
                const isMatching = !c.faceUp && (
                  (isMyAction && effectiveAction.role === c.role) ||
                  (game.phase === "block" && blockRoles.has(c.role)) ||
                  (game.phase === "prove" && game.currentChallenge?.role === c.role)
                );
                return (
                  <button
                    key={c.index}
                    type="button"
                    className={`turn-modal__pill${c.faceUp ? " is-revealed" : ""}${isMatching ? " is-matching" : ""}`}
                    style={{ "--role-color": ROLES[c.role].color } as CSSProperties}
                    onClick={() => onInspectRole(c.role)}
                    title={`${t("inspectCard")}: ${ROLES[c.role].name}`}
                  >
                    <img className="turn-modal__thumb" src={`assets/cards/${c.role === "inquisitor" ? "inquisitor-reformation" : c.role}.webp`} alt="" aria-hidden="true" />
                    <RoleInsignia role={c.role} />
                    <span>{ROLES[c.role].name}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="turn-modal__bar-right">
            <TurnTimerBadge deadline={turnDeadline} />
            <button type="button" className="button button--quiet turn-modal__peek" onClick={onMinimize}>
              <Eye size={15} /> {t("viewTable")}
            </button>
          </div>
        </div>

        <div className="turn-modal__body">
          {game.phase === "chooseFaction" && game.currentResponderId === viewerId ? (
            <section className="decision-panel decision-panel--stack decision-panel--allegiance">
              <div className="decision-copy">
                <span className="decision-kicker" style={{ color: "#d5b46c" }}>REFORMATION · ALLEGIANCE</span>
                <h2>{lang === "th" ? "เลือกฝ่ายเริ่มต้น" : "Choose your allegiance"}</h2>
                <p>{lang === "th" ? "คุณเป็นผู้เล่นคนแรก เลือก Loyalist หรือ Reformist แล้วผู้เล่นที่เหลือจะสลับฝ่ายตามลำดับ" : "As the first player, choose Loyalist or Reformist. The remaining players will alternate factions in turn order."}</p>
              </div>
              <div className="decision-buttons allegiance-choice-grid">
                <button
                  type="button"
                  className="allegiance-choice-card allegiance-choice-card--loyalist holo-card"
                  style={{ "--role-color": "#d64a42" } as CSSProperties}
                  aria-label={lang === "th" ? "เลือกฝ่าย Loyalist" : "Choose the Loyalist faction"}
                  onPointerDown={(e) => holoPointerMove(e, reduceMotion)}
                  onPointerMove={(e) => holoPointerMove(e, reduceMotion)}
                  onPointerUp={holoPointerLeave}
                  onPointerCancel={holoPointerLeave}
                  onPointerLeave={holoPointerLeave}
                  onClick={() => onChooseFaction("loyalist")}
                >
                  <img src="assets/cards/loyalist-faction.webp" alt="" aria-hidden="true" draggable={false} />
                  <span className="holo-sheen" aria-hidden="true" />
                  <span className="holo-glare" aria-hidden="true" />
                  <span className="allegiance-choice-card__caption">
                    <span className="allegiance-choice-card__title">Loyalist</span>
                    {lang === "th" && <small>ฝ่ายผู้ภักดี</small>}
                  </span>
                </button>
                <button
                  type="button"
                  className="allegiance-choice-card allegiance-choice-card--reformist holo-card"
                  style={{ "--role-color": "#43bde3" } as CSSProperties}
                  aria-label={lang === "th" ? "เลือกฝ่าย Reformist" : "Choose the Reformist faction"}
                  onPointerDown={(e) => holoPointerMove(e, reduceMotion)}
                  onPointerMove={(e) => holoPointerMove(e, reduceMotion)}
                  onPointerUp={holoPointerLeave}
                  onPointerCancel={holoPointerLeave}
                  onPointerLeave={holoPointerLeave}
                  onClick={() => onChooseFaction("reformist")}
                >
                  <img src="assets/cards/reformist-faction.webp" alt="" aria-hidden="true" draggable={false} />
                  <span className="holo-sheen" aria-hidden="true" />
                  <span className="holo-glare" aria-hidden="true" />
                  <span className="allegiance-choice-card__caption">
                    <span className="allegiance-choice-card__title">Reformist</span>
                    {lang === "th" && <small>ฝ่ายปฏิรูป</small>}
                  </span>
                </button>
              </div>
            </section>
          ) : isMyAction ? (
            <section className="action-panel">
              <div className="action-panel__heading">
                <div>
                  <p className="eyebrow">02 / {t("chooseAction")}</p>
                  <h2>{t("chooseAction")}</h2>
                  <p>{t("actionHint")}</p>
                </div>
                <span className="turn-stamp">{t("turn")} {String(game.turnNumber).padStart(2, "0")}</span>
              </div>
              {forced && (
                <div className="mandatory-banner">
                  <Zap size={16} /> {t("mustCoup")}
                </div>
              )}
              <div className="action-grid">
                {availableActions.map((action) => {
                  const costs = getActionCost(action.id);
                  const unavailable = isActionUnavailable(action);
                  const selected = effectiveAction.id === action.id;
                  const roleColor = action.role ? ROLES[action.role].color : "#d4c48d";
                  const hasRole = Boolean(action.role && hiddenCards.some((c) => c.role === action.role));
                  const quickStat =
                    action.id === "income"
                      ? "+1"
                      : action.id === "foreignAid"
                        ? "+2"
                        : action.id === "taxes"
                          ? "+3"
                          : action.id === "steal"
                            ? (lang === "th" ? "ขโมย 2" : "Steal 2")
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
                                        ? (lang === "th" ? "ตรวจ 1" : "Look 1")
                                        : (lang === "th" ? (game.reformation ? "จั่ว 1" : "จั่ว 2") : (game.reformation ? "Draw 1" : "Draw 2"));
                  return (
                    <button
                      key={action.id}
                      type="button"
                      className={`action-card${selected ? " is-selected" : ""}${unavailable ? " is-unavailable" : ""}${hasRole ? " is-owned-role" : ""}`}
                      style={{ "--role-color": roleColor } as CSSProperties}
                      disabled={unavailable}
                      aria-pressed={selected}
                      onClick={() => onSelectAction(action.id)}
                      onDoubleClick={() => {
                        if (unavailable) return;
                        if (!action.kind.includes("target")) {
                          onDeclare(action.id);
                          return;
                        }
                        const targets = getActionTargets(action.id);
                        if (targets.length === 1) {
                          onDeclare(action.id, targets[0].id);
                        } else if (selected && validTarget) {
                          onDeclare(action.id, validTarget);
                        }
                      }}
                    >
                      <span className={`action-seal${action.role ? "" : " action-seal--plain"}`} style={{ "--role-color": roleColor } as CSSProperties}>
                        {action.role ? <RoleInsignia role={action.role} /> : action.id === "income" ? <Coin3D size={22} reduceMotion={reduceMotion} /> : action.id === "coup" ? <Zap size={18} /> : <Crown size={18} />}
                      </span>
                      <span className="action-card__body">
                        <span className="action-card__title-row">
                          <strong>{lang === "th" ? action.nameTh : action.name}</strong>
                          <span className={`action-stat${costs > 0 ? " is-cost" : ""}`}>{quickStat}</span>
                        </span>
                        <small>{lang === "th" ? action.detailTh : action.detail}</small>
                      </span>
                      <span className={`action-card__tag${hasRole ? " is-truth" : action.role ? " is-bluff" : ""}`}>
                        {action.role
                          ? hasRole
                            ? (lang === "th" ? `มีไพ่จริง ✓ · ${ROLES[action.role].name.toUpperCase()}` : `HOLDING ✓ · ${ROLES[action.role].name.toUpperCase()}`)
                            : (lang === "th" ? `บลัฟ · ${ROLES[action.role].name.toUpperCase()}` : `BLUFF · ${ROLES[action.role].name.toUpperCase()}`)
                          : action.id === "coup"
                            ? t("tagNoChallenge")
                            : action.id === "foreignAid"
                              ? t("tagDukeBlock")
                              : action.id === "embezzle"
                                ? (lang === "th" ? "ทุกคนท้าทายได้" : "ANYONE MAY CHALLENGE")
                              : t("tagOpenAction")}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="action-confirm">
                <div className="action-confirm__copy">
                  <span>
                    {effectiveAction.role
                      ? `${lang === "th" ? "อ้างบทบาท" : "CLAIM THE ROLE"} · ${ROLES[effectiveAction.role].name}`
                      : effectiveAction.id === "embezzle"
                        ? (lang === "th" ? "อ้างว่าไม่มี Duke" : "CLAIM NO DUKE")
                      : lang === "th" ? "การกระทำที่เลือก" : "SELECTED MOVE"}
                  </span>
                  <strong>{lang === "th" ? effectiveAction.nameTh : effectiveAction.name}</strong>
                </div>

                {targetNeeded && (
                  <div className="target-picker" role="group" aria-label={t("target")}>
                    <span className="target-picker__label">{t("target")}</span>
                    <div className="target-pills">
                      {rivals.map((rival) => {
                        const cardsLeft = rival.influence.filter((c) => !c.faceUp).length;
                        const picked = rival.id === validTarget;
                        return (
                          <button
                            key={rival.id}
                            type="button"
                            className={`target-pill${picked ? " is-selected" : ""}`}
                            aria-pressed={picked}
                            onClick={() => onSelectTarget(rival.id)}
                            onDoubleClick={() => onDeclare(effectiveAction.id, rival.id)}
                          >
                            <strong>
                              {rival.name}
                              {rival.faction && (
                                <span className={`faction-dot faction-dot--${rival.faction}`} title={rival.faction} />
                              )}
                            </strong>
                            <small><Coin3D size={15} reduceMotion={reduceMotion} />{rival.coins} · {cardsLeft} {t("cardsLeft")}</small>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  className="button button--primary"
                  disabled={targetNeeded && !validTarget}
                  onClick={() => onDeclare(effectiveAction.id, targetNeeded ? validTarget : undefined)}
                >
                  {t("confirm")} <ArrowRight size={16} />
                </button>
              </div>
            </section>
          ) : (
            <div className="response-host response-host--modal">
              {game.phase === "block" && pending && (() => {
                const actor = game.players.find((p) => p.id === pending.actorId);
                const actId = pending.action.id;
                const isFA = actId === "foreignAid" || actId === "embezzle";
                const thPhrase = actId === "foreignAid"
                  ? <>ขอรับ <strong className="log-action">เงินช่วยเหลือ (+2 เหรียญ)</strong></>
                  : actId === "embezzle"
                    ? <>กำลัง <strong className="log-action">ยักยอกคลังกลาง (+{game.treasuryReserve} เหรียญ)</strong></>
                    : actId === "assassinate"
                      ? <>กำลัง <strong className="log-action">ลอบสังหารคุณ</strong></>
                      : <>กำลัง <strong className="log-action">ขโมยเหรียญจากคุณ</strong></>;
                const enPhrase = actId === "foreignAid"
                  ? <>is taking <strong className="log-action">Foreign Aid (+2 coins)</strong></>
                  : actId === "embezzle"
                    ? <>is trying to <strong className="log-action">Embezzle (+{game.treasuryReserve} coins)</strong></>
                    : actId === "assassinate"
                      ? <>is trying to <strong className="log-action">Assassinate you</strong></>
                      : <>is trying to <strong className="log-action">Steal from you</strong></>;
                return (
                  <div className="decision-panel decision-panel--prompt">
                    <div className="decision-copy">
                      <span className="decision-kicker">{t("blockOptions")}</span>
                      <h3>
                        <strong className="log-player">{actor?.name}</strong>{" "}
                        {lang === "th" ? thPhrase : enPhrase}
                      </h3>
                      <p>
                        {isFA
                          ? (lang === "th" ? "อ้าง Duke เพื่อบล็อกไม่ให้รับ 2 เหรียญ หรือปล่อยผ่าน" : "Claim Duke to block the 2 coins, or allow it.")
                          : (lang === "th" ? "เลือกบทบาทเพื่อบล็อก (อีกฝ่ายอาจท้าทายได้) หรือยอมให้ทำ" : "Claim a matching role to block (can be challenged), or allow it.")}
                      </p>
                    </div>
                    <div className="decision-buttons">
                      {pending.blockRoles.map((role) => {
                        const holdsBlock = hiddenCards.some((c) => c.role === role);
                        return (
                          <button
                            key={role}
                            type="button"
                            className={`button ${holdsBlock ? "button--primary" : "button--secondary"}`}
                            onClick={() => onBlock("block", role)}
                          >
                            {t("block")} · {ROLES[role].name}
                            <span className={`block-truth-chip${holdsBlock ? " is-truth" : ""}`}>
                              {holdsBlock ? (lang === "th" ? "มีไพ่จริง ✓" : "Holding ✓") : (lang === "th" ? "บลัฟ" : "Bluff")}
                            </span>
                          </button>
                        );
                      })}
                      <button type="button" className="button button--quiet" onClick={() => onBlock("allow")}>
                        {t("allow")}
                      </button>
                    </div>
                  </div>
                );
              })()}

              {game.phase === "challenge" && pending && game.challengeRole && (() => {
                const isBlock = game.challengeContext === "block";
                const isEmbezzle = game.challengeContext === "embezzle";
                const claimantId = isBlock ? pending.blockerId : pending.actorId;
                const claimant = game.players.find((p) => p.id === claimantId);
                const actor = game.players.find((p) => p.id === pending.actorId);
                const target = pending.action.targetId ? game.players.find((p) => p.id === pending.action.targetId) : null;
                const actId = pending.action.id;
                const roleObj = ROLES[game.challengeRole];
                const targetNameTh = target ? (target.id === viewerId ? "คุณ" : target.name) : "";
                const targetNameEn = target ? (target.id === viewerId ? "you" : target.name) : "";
                const actorOwnerTh = actor?.id === viewerId ? "ของคุณ" : `ของ ${actor?.name ?? ""}`;
                const actorOwnerEn = actor?.id === viewerId ? "your" : `${actor?.name ?? ""}'s`;

                const actionPhraseTh = isBlock
                  ? actId === "foreignAid"
                    ? <>บล็อก <strong className="log-action">เงินช่วยเหลือ</strong> {actorOwnerTh}</>
                    : actId === "embezzle"
                      ? <>บล็อก <strong className="log-action">การยักยอกคลังกลาง</strong> {actorOwnerTh}</>
                      : actId === "assassinate"
                        ? <>บล็อก <strong className="log-action">การลอบสังหาร</strong> {actorOwnerTh}</>
                        : <>บล็อก <strong className="log-action">การขโมย</strong> {actorOwnerTh}</>
                  : actId === "steal"
                    ? <><strong className="log-action">ขโมยเหรียญ</strong> จาก <strong className="log-player">{targetNameTh}</strong></>
                    : actId === "assassinate"
                      ? <><strong className="log-action">ลอบสังหาร</strong> <strong className="log-player">{targetNameTh}</strong></>
                      : actId === "examine"
                        ? <><strong className="log-action">ตรวจไพ่</strong> ของ <strong className="log-player">{targetNameTh}</strong></>
                        : actId === "taxes"
                          ? <><strong className="log-action">เก็บภาษี (+3 เหรียญ)</strong></>
                          : <><strong className="log-action">สลับไพ่</strong></>;

                const actionPhraseEn = isBlock
                  ? actId === "foreignAid"
                    ? <>block {actorOwnerEn} <strong className="log-action">Foreign Aid</strong></>
                    : actId === "embezzle"
                      ? <>block {actorOwnerEn} <strong className="log-action">Embezzle</strong></>
                      : actId === "assassinate"
                        ? <>block {actorOwnerEn} <strong className="log-action">Assassination</strong></>
                        : <>block {actorOwnerEn} <strong className="log-action">Steal</strong></>
                  : actId === "steal"
                    ? <><strong className="log-action">Steal</strong> from <strong className="log-player">{targetNameEn}</strong></>
                    : actId === "assassinate"
                      ? <><strong className="log-action">Assassinate</strong> <strong className="log-player">{targetNameEn}</strong></>
                      : actId === "examine"
                        ? <><strong className="log-action">Examine</strong> <strong className="log-player">{targetNameEn}</strong>'s card</>
                        : actId === "taxes"
                          ? <>collect <strong className="log-action">Tax (+3 coins)</strong></>
                          : <><strong className="log-action">Exchange cards</strong></>;

                return (
                  <div className="decision-panel decision-panel--prompt">
                    <div className="decision-copy">
                      <span className="decision-kicker" style={{ color: isEmbezzle ? "#d5b46c" : roleObj.color }}>
                        {isEmbezzle
                          ? (lang === "th" ? "ท้าทายการยักยอก · อ้างว่าไม่มี Duke" : "CHALLENGE EMBEZZLEMENT · CLAIMS NO DUKE")
                          : `${isBlock ? t("block") : t("challenge")} · ${roleObj.name}`}
                      </span>
                      <h3>
                        {isEmbezzle ? (
                          lang === "th"
                            ? <><strong className="log-player">{claimant?.name}</strong> อ้างว่าไม่มี Duke เพื่อยักยอกเหรียญ {game.treasuryReserve} เหรียญจากคลังกลาง</>
                            : <><strong className="log-player">{claimant?.name}</strong> claims to have no Duke and embezzle {game.treasuryReserve} Reserve coins</>
                        ) : (
                          <>
                            <strong className="log-player">{claimant?.name}</strong>{" "}
                            {lang === "th" ? "อ้าง " : "claims "}
                            <span className="log-role" style={{ "--role-color": roleObj.color } as CSSProperties}>{roleObj.name}</span>{" "}
                            {lang === "th" ? "เพื่อ " : "to "}
                            {lang === "th" ? actionPhraseTh : actionPhraseEn}
                          </>
                        )}
                      </h3>
                      <p>
                        {isEmbezzle
                          ? (lang === "th"
                              ? `ถ้ามี Duke ผู้กล่าวอ้างเสียไพ่ 1 ใบ · ถ้าไม่มี Duke ผู้กล่าวอ้างเลือกยอมเสียไพ่ หรือเปิดไพ่คว่ำทั้งหมดเพื่อสับและจั่วทดแทน ซึ่งทำให้คุณเสียไพ่ 1 ใบ`
                              : `If they have Duke, ${claimant?.name ?? "they"} lose an influence. Without Duke, they may concede and lose one, or show and replace all hidden cards so you lose one.`)
                          : lang === "th"
                            ? `จับโกหกได้ → ${claimant?.name ?? "อีกฝ่าย"} เสียไพ่ 1 ใบ · ถ้ามีจริง → คุณเสียไพ่ 1 ใบ`
                            : `If bluffing, ${claimant?.name ?? "they"} lose a card · If true, you lose one.`}
                      </p>
                    </div>
                    <div className="decision-buttons">
                      <button type="button" className="button button--danger" onClick={() => onChallenge("challenge")}>
                        {t("challenge")}
                      </button>
                      <button type="button" className="button button--quiet" onClick={() => onChallenge("pass")}>
                        {t("pass")}
                      </button>
                    </div>
                  </div>
                );
              })()}

              {game.phase === "embezzleResponse" && game.currentChallenge?.context === "embezzle" && game.currentChallenge.claimantId === viewerId && (() => (
                <div className="decision-panel decision-panel--stack">
                  <div className="decision-copy">
                    <span className="decision-kicker" style={{ color: "#d5b46c" }}>
                      {lang === "th" ? "ตอบคำท้า Embezzle" : "ANSWER THE EMBEZZLE CHALLENGE"}
                    </span>
                    <h3>{lang === "th" ? "คุณไม่มี Duke จะเปิดไพ่หรือยอมแพ้คำท้า?" : "You have no Duke. Show your cards or concede?"}</h3>
                    <p>
                      {lang === "th"
                        ? "เปิดไพ่คว่ำทั้งหมดเพื่อสับและจั่วทดแทน แล้วผู้ท้าทายจะเสียไพ่ 1 ใบและคุณรับเหรียญในคลังกลาง หรือยอมแพ้คำท้าและเสียไพ่ 1 ใบโดยไม่รับเหรียญ"
                        : "Show all hidden cards to shuffle and replace them; the challenger then loses an influence and you take the Reserve. Or concede, lose an influence, and leave the Reserve untouched."}
                    </p>
                  </div>
                  <div className="decision-buttons">
                    <button type="button" className="button button--primary" onClick={() => onEmbezzleResponse("show")}>
                      {lang === "th" ? "เปิดไพ่และยักยอก" : "Show cards and Embezzle"}
                    </button>
                    <button type="button" className="button button--danger" onClick={() => onEmbezzleResponse("concede")}>
                      {lang === "th" ? "ยอมแพ้คำท้า" : "Concede the challenge"}
                    </button>
                  </div>
                </div>
              ))()}

              {game.phase === "prove" && game.currentChallenge && (() => {
                const matching = hiddenCards.filter((c) => c.role === game.currentChallenge?.role);
                return (
                  <div className="decision-panel decision-panel--stack">
                    <div className="decision-copy">
                      <span className="decision-kicker">{t("revealProofTitle")} · {ROLES[game.currentChallenge.role].name}</span>
                      <h3>{t("revealProofHint")}</h3>
                      <p>{t("proveHint")}</p>
                    </div>
                    <div className="proof-options">
                      {matching.map((card) => (
                        <button key={card.index} type="button" className="proof-choice" onClick={() => onProve("prove", card.index)}>
                          <RoleCard role={card.role} lang={lang} compact reduceMotion={reduceMotion} />
                          <span>{t("prove")}</span>
                        </button>
                      ))}
                      {matching.length === 0 && <p className="field-hint">{t("declineHint")}</p>}
                    </div>
                    <button type="button" className="button button--quiet" onClick={() => onProve("decline")}>
                      {t("decline")}
                    </button>
                  </div>
                );
              })()}

              {game.phase === "loseInfluence" && (() => {
                const loss = game.loss;
                const actor = game.players.find((p) => p.id === loss?.actorId);
                const reasonTitle = loss?.reason === "coup"
                  ? (lang === "th" ? `${actor?.name ?? "คู่แข่ง"} ทำรัฐประหารใส่คุณ` : `${actor?.name ?? "A rival"} launched a Coup on you`)
                  : loss?.reason === "assassinate"
                    ? (lang === "th" ? `${actor?.name ?? "คู่แข่ง"} ลอบสังหารคุณสำเร็จ` : `${actor?.name ?? "A rival"}'s Assassination succeeded`)
                    : loss?.context === "embezzle" && loss.outcome === "embezzleHasDuke"
                      ? (lang === "th" ? "คุณมี Duke คลังกลางจึงไม่ถูกยักยอก" : "You had the Duke; the Reserve stays untouched")
                      : loss?.context === "embezzle" && loss.outcome === "challengerLost"
                        ? (lang === "th" ? "ท้าทายผิด อีกฝ่ายไม่มี Duke และยักยอกสำเร็จ" : "Challenge failed — they had no Duke and embezzled")
                    : loss?.context === "embezzle" && loss.outcome === "embezzleConceded"
                      ? (lang === "th" ? "คุณยอมแพ้คำท้า คลังกลางจึงไม่ถูกยักยอก" : "You conceded the challenge; the Reserve stays untouched")
                    : loss?.outcome === "challengerLost"
                      ? (lang === "th" ? "คุณท้าทายผิด! อีกฝ่ายมีไพ่จริง" : "Challenge failed — they proved the card")
                      : loss?.outcome === "claimantLost"
                        ? (lang === "th" ? "คุณไม่พิสูจน์คำกล่าวอ้าง" : "You declined proof")
                        : (lang === "th" ? "คุณต้องเสียไพ่ 1 ใบ" : "You lose an influence");
                const subText = lang === "th"
                  ? "เลือกไพ่ 1 ใบที่จะทิ้ง (ใบที่เลือกจะถูกหงายออกและใช้ไม่ได้อีก)"
                  : "Choose 1 card to discard (it turns face-up and cannot be used again).";
                return (
                  <div className="decision-panel decision-panel--stack">
                    <div className="decision-copy">
                      <span className="decision-kicker" style={{ color: "#ef6c5d" }}>
                        {lang === "th" ? "เสียไพ่ 1 ใบ" : "LOSE AN INFLUENCE"}
                      </span>
                      <h3>{reasonTitle}</h3>
                      <p>{subText}</p>
                    </div>
                    <div className="proof-options">
                      {hiddenCards.map((card) => (
                        <button key={card.index} type="button" className="proof-choice" onClick={() => onLoseInfluence(card.index)}>
                          <RoleCard role={card.role} lang={lang} compact reduceMotion={reduceMotion} />
                          <span className="proof-choice__cta">{lang === "th" ? "ทิ้งใบนี้" : "Discard"}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {game.phase === "examineSelect" && pending?.examine?.targetId === viewerId && (() => {
                const actor = game.players.find((p) => p.id === pending.actorId);
                return (
                  <div className="decision-panel decision-panel--stack">
                    <div className="decision-copy">
                      <span className="decision-kicker" style={{ color: ROLES.inquisitor.color }}>
                        {ROLES.inquisitor.name} · {lang === "th" ? "เลือกไพ่ให้ตรวจ" : "CHOOSE A CARD TO SHOW"}
                      </span>
                      <h3>
                        {lang === "th" ? `${actor?.name ?? "Inquisitor"} ขอให้คุณเลือกไพ่คว่ำหนึ่งใบ` : `${actor?.name ?? "The Inquisitor"} asks you to choose one hidden card`}
                      </h3>
                      <p>{lang === "th" ? "ไพ่ที่เลือกจะแสดงให้ Inquisitor ดูเป็นการส่วนตัว" : "Only the Inquisitor will see the selected card."}</p>
                    </div>
                    <div className="proof-options">
                      {hiddenCards.map((card) => (
                        <button key={card.index} type="button" className="proof-choice" onClick={() => onExamineSelect(card.index)}>
                          <RoleCard role={card.role} lang={lang} compact reduceMotion={reduceMotion} />
                          <span>{lang === "th" ? "เลือกใบนี้ให้ดู" : "Show this card"}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {game.phase === "examine" && pending?.examine?.role && (() => {
                const exTarget = game.players.find((p) => p.id === pending.examine!.targetId);
                const exRole = pending.examine.role;
                return (
                  <div className="decision-panel decision-panel--stack">
                    <div className="decision-copy">
                      <span className="decision-kicker" style={{ color: ROLES.inquisitor.color }}>
                        {ROLES.inquisitor.name} · {lang === "th" ? "ตรวจไพ่คู่แข่ง" : "EXAMINE CARD"}
                      </span>
                      <h3>
                        {lang === "th"
                          ? `${exTarget?.name ?? ""} เปิดไพ่ ${ROLES[exRole].name} ให้คุณดู`
                          : `${exTarget?.name ?? ""} showed you ${ROLES[exRole].name}`}
                      </h3>
                      <p>
                        {lang === "th"
                          ? "เลือกว่าจะคืนไพ่ใบนี้เข้ากองและบังคับให้จั่วใบใหม่ หรือคืนไพ่ใบเดิมให้เจ้าของ"
                          : "Force them to shuffle this card back and draw a new one, or let them keep it."}
                      </p>
                    </div>
                    <div className="draw-ritual-modal__revealed" style={{ marginInline: "auto" }}>
                      <RoleCard role={exRole} lang={lang} compact reduceMotion={reduceMotion} />
                    </div>
                    <div className="decision-buttons">
                      <button type="button" className="button button--primary" onClick={() => onExamine("forceSwap")}>
                        {lang === "th" ? "สั่งเปลี่ยนไพ่ใบใหม่" : "Force swap"} <ArrowRight size={15} />
                      </button>
                      <button type="button" className="button button--quiet" onClick={() => onExamine("keep")}>
                        {lang === "th" ? "ปล่อยให้เก็บไว้" : "Let them keep"}
                      </button>
                    </div>
                  </div>
                );
              })()}

              {game.phase === "exchange" && pending?.draw && (() => {
                const needCount = hiddenCards.length;
                const drawCount = pending.draw.length;
                const exchangeRole = game.reformation ? ROLES.inquisitor : ROLES.ambassador;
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
                  <div className="decision-panel decision-panel--stack">
                    <div className="decision-copy">
                      <span className="decision-kicker">{exchangeRole.name} · {t("chooseSwap")}</span>
                      <h3>{hasDrawnExchange
                        ? (lang === "th" ? `จั่วไพ่ ${drawCount} ใบจากกองกลางแล้ว` : `Drew ${drawCount} card${drawCount === 1 ? "" : "s"} from the Court deck`)
                        : (lang === "th" ? `กดสุ่มจั่วไพ่ ${drawCount} ใบจากกองกลาง` : `Draw ${drawCount} card${drawCount === 1 ? "" : "s"} from the Court deck`)}</h3>
                      <p>
                        {!hasDrawnExchange
                          ? (lang === "th" ? `กดที่กองไพ่เพื่อสุ่มจั่ว ${drawCount} ใบ จากนั้นแตะพลิกเปิดดูเองทีละใบ` : `Click the deck to draw ${drawCount} random card${drawCount === 1 ? "" : "s"}, then flip them yourself.`)
                          : !allDrawsFlipped
                            ? (lang === "th"
                                ? (drawCount === 1
                                    ? "แตะพลิกเปิดดูไพ่ที่จั่วมาก่อน แล้วค่อยเลือกเก็บไพ่ที่ต้องการ"
                                    : `แตะพลิกเปิดดูไพ่ ${drawCount} ใบที่จั่วมาก่อน แล้วค่อยเลือกเก็บไพ่ที่ต้องการ`)
                                : (drawCount === 1
                                    ? "Tap to flip the drawn card first, then pick which cards to keep."
                                    : `Tap to flip all ${drawCount} drawn cards first, then pick which cards to keep.`))
                            : (lang === "th"
                                ? `เลือกเก็บไว้ ${needCount} ใบจากทั้งหมด ${poolCards.length} ใบ (เลือกแล้ว ${keptPoolIndices.length} / ${needCount})`
                                : `Pick ${needCount} of ${poolCards.length} cards to keep (${keptPoolIndices.length} / ${needCount} selected)`)}
                      </p>
                    </div>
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
                            <strong>{lang === "th" ? `กดสุ่มจั่วไพ่ ${drawCount} ใบ` : `Draw ${drawCount} card${drawCount === 1 ? "" : "s"}`}</strong>
                            <small>{lang === "th" ? "สำรับกองกลาง" : "Court deck"}</small>
                          </span>
                        </button>
                      </div>
                    ) : (
                      <div className="exchange-pool">
                        {poolCards.map((item) => {
                          if (item.isDrawn && item.drawIdx !== undefined && !revealedDraws[item.drawIdx]) {
                            const dIdx = item.drawIdx;
                            return (
                              <button
                                key={item.key}
                                type="button"
                                className="proof-choice proof-choice--unflipped"
                                data-no-tap
                                onClick={() => {
                                  playCue("reveal", muted);
                                  setRevealedDraws((prev) => ({ ...prev, [dIdx]: true }));
                                }}
                              >
                                <div
                                  className="deck-back-card deck-back-card--inline holo-card"
                                  onPointerMove={(e) => holoPointerMove(e, reduceMotion)}
                                  onPointerLeave={holoPointerLeave}
                                >
                                  <span className="holo-sheen" aria-hidden="true" />
                                  <span className="holo-glare" aria-hidden="true" />
                                  <span className="deck-back-card__crest"><Crown size={20} /></span>
                                  <span className="deck-back-card__label">{lang === "th" ? "แตะเพื่อพลิกไพ่" : "Tap to flip"}</span>
                                </div>
                                <span>{lang === "th" ? "ไพ่ที่จั่ว · แตะเปิด" : "Drawn · Tap to flip"}</span>
                              </button>
                            );
                          }
                          const picked = keptPoolSet.has(item.key);
                          return (
                            <button
                              key={item.key}
                              type="button"
                              className={`proof-choice${item.isDrawn ? " deal-flip-face-sm" : ""}${picked ? " is-picked" : ""}`}
                              disabled={!allDrawsFlipped}
                              onClick={() => toggleKeep(item.key)}
                            >
                              <RoleCard role={item.role} lang={lang} compact reduceMotion={reduceMotion} />
                              <span>
                                {picked
                                  ? (lang === "th" ? `เก็บไว้ ✓ · ${ROLES[item.role].name}` : `Keep ✓ · ${ROLES[item.role].name}`)
                                  : item.isDrawn
                                    ? (lang === "th" ? `จั่วใหม่ · ${ROLES[item.role].name}` : `New · ${ROLES[item.role].name}`)
                                    : (lang === "th" ? `ในมือ · ${ROLES[item.role].name}` : `In hand · ${ROLES[item.role].name}`)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <div className="decision-buttons">
                      <button type="button" className="button button--quiet" onClick={() => onExchange(null)}>
                        {t("keepCurrent")}
                      </button>
                      <button
                        type="button"
                        className="button button--primary"
                        disabled={!hasDrawnExchange || !allDrawsFlipped || keptPoolIndices.length !== needCount}
                        onClick={() => {
                          const keepRoles = keptPoolIndices
                            .map((k) => poolCards.find((c) => c.key === k)?.role)
                            .filter((r): r is RoleId => Boolean(r));
                          if (keepRoles.length === needCount) onExchange({ keepRoles });
                        }}
                      >
                        {t("finishSwap")} ({keptPoolIndices.length}/{needCount}) <ArrowRight size={16} />
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
