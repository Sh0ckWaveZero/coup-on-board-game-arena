import { useEffect } from "react";
import type { RoleId } from "../../../shared/engine";
import { playCue } from "../../audio/audio";
import { selectKeptRoles, type TurnResponsePanelProps } from "./turnModel";

export type PoolCard = { key: number; role: RoleId; drawIndex: number | null; revealed: boolean; picked: boolean };

/** The cards in hand and the drawn ones as one pool: draw, turn each new card over, then pick which to keep. */
export function useExchangePool(draw: readonly RoleId[], {
  hiddenCards, muted, onExchange, keptPoolIndices, setKeptPoolIndices, hasDrawnExchange, setHasDrawnExchange, revealedDraws, setRevealedDraws,
}: TurnResponsePanelProps) {
  const needCount = hiddenCards.length;
  const allDrawsFlipped = draw.every((_, i) => revealedDraws[i]);
  const kept = new Set(keptPoolIndices);
  const poolCards: PoolCard[] = [
    ...hiddenCards.map((card, i) => ({ key: i, role: card.role, drawIndex: null, revealed: true, picked: kept.has(i) })),
    ...draw.map((role, i) => {
      const key = needCount + i;
      return { key, role, drawIndex: i, revealed: Boolean(revealedDraws[i]), picked: kept.has(key) };
    }),
  ];

  // The drawn cards wait face down until tapped. Decode their portraits up front, so the art is
  // there on the first frame a card turns face up instead of popping in a few frames late.
  useEffect(() => {
    for (const image of document.querySelectorAll<HTMLImageElement>(".exchange-flip__face--front .role-card__portrait")) {
      void image.decode?.().catch(() => {});
    }
  }, [hasDrawnExchange]);

  const drawCards = () => {
    playCue("shuffle", muted);
    setHasDrawnExchange(true);
  };
  const toggleKeep = (key: number) => {
    setKeptPoolIndices((current) => {
      if (current.includes(key)) return current.filter((other) => other !== key);
      if (current.length >= needCount) return [...current.slice(1), key];
      return [...current, key];
    });
  };
  const tapCard = ({ key, drawIndex, revealed }: PoolCard) => {
    if (drawIndex !== null && !revealed) {
      playCue("reveal", muted);
      setRevealedDraws((previous) => ({ ...previous, [drawIndex]: true }));
    } else if (allDrawsFlipped) {
      toggleKeep(key);
    }
  };
  const finish = () => {
    const keepRoles = selectKeptRoles(keptPoolIndices, poolCards, needCount);
    if (keepRoles) onExchange({ keepRoles });
  };

  return {
    poolCards,
    needCount,
    allDrawsFlipped,
    canFinish: hasDrawnExchange && allDrawsFlipped && keptPoolIndices.length === needCount,
    drawCards,
    tapCard,
    finish,
  };
}
