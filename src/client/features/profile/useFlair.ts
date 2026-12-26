import type { CSSProperties } from "react";
import useSWR from "swr";
import type { Flair } from "../../../shared/rewards";
import { useAppView } from "../../app/appView";
import { appBasePath } from "../../app/model";
import { loadMember } from "./Member";

export const cardBackUrl = (card: Flair["card"]) => (card === "classic" ? undefined : `${appBasePath()}${card}.webp`);

/** Spread on whatever holds one player's cards: the card backs inside take that player's look. */
export function cardSkin(flair: Pick<Flair, "card" | "effect"> | undefined) {
  if (!flair) return {};
  const url = cardBackUrl(flair.card);
  return {
    "data-card": flair.card,
    "data-effect": flair.effect,
    style: url ? ({ "--bg-card-back": `url("${url}")` } as CSSProperties) : undefined,
  };
}

/** Looks up a player's flair. A solo game has no roster, so the viewer's own comes from their account. */
export function useFlair() {
  const { rosterPlayers, roomId, myId } = useAppView();
  const { data } = useSWR(roomId ? null : "member", loadMember, { revalidateIfStale: false, revalidateOnFocus: false });
  return (playerId: string): Flair | undefined => {
    if (roomId) return rosterPlayers.find((player) => player.id === playerId)?.flair;
    if (playerId !== myId || !data?.me) return undefined;
    return { image: data.me.image, level: data.level, card: data.me.card, effect: data.me.effect };
  };
}
