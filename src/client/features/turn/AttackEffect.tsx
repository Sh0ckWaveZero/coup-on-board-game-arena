import { SunCoin } from "../../components/SunCoin";
import type { ActionId } from "../../../shared/engine";
import { slashArt } from "../../lib/cardArt";

/** The attack landing on its target, once: a blade cuts, coins leave for the thief, or a lens passes over the cards. */
export function AttackEffect({ actionId, coins = 4 }: { actionId: ActionId; coins?: number }) {
  switch (actionId) {
    case "assassinate": return <span className="duel-fx duel-fx--slash" aria-hidden="true" style={{ backgroundImage: `url(${slashArt("assassinate", true)})` }} />;
    case "steal": return <span className="duel-fx duel-fx--coins" aria-hidden="true">{Array.from({ length: coins }, (_, index) => <i key={index}><SunCoin size={22} /></i>)}</span>;
    case "examine": return <span className="duel-fx duel-fx--lens" aria-hidden="true" />;
    default: return null;
  }
}
