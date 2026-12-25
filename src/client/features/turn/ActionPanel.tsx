import { useContext, type CSSProperties } from "react";
import { ArrowRight } from "lucide-react";
import { ROLES, type ActionId, type GameView, type Lang } from "../../../shared/engine";
import { roleColor } from "../../lib/theme";
import { m } from "../../../paraglide/messages";
import { ClaimTag, DetailsContext, DetailsToggle } from "./verdict";
import { useQuestionFocus } from "./useQuestionFocus";
import { type HiddenCard, type TurnAvailableAction } from "./turnModel";
import { actionTile, actionTiles, courtArtwork } from "./actionArt";

export interface ActionPanelProps {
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
