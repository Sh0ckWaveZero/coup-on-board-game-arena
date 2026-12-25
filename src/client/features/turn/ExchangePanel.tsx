import { useEffect } from "react";
import { Crown } from "lucide-react";
import { ROLES, type RoleId } from "../../../shared/engine";
import { playCue } from "../../audio/audio";
import { holoPointerLeave, holoPointerMove, RoleCard } from "../../components/RoleCard";
import { m } from "../../../paraglide/messages";
import { InspectableChoice, VerdictActions, VerdictPanel } from "./verdict";
import { type TurnResponsePanelProps, selectKeptRoles } from "./turnModel";
import { actionTiles } from "./actionArt";

export function ExchangeResponsePanel({ game, onInspectRole, lang, reduceMotion, muted, hiddenCards, t, onExchange, keptPoolIndices, setKeptPoolIndices, hasDrawnExchange, setHasDrawnExchange, revealedDraws, setRevealedDraws }: TurnResponsePanelProps) {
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
