import type { FactionId } from "../../shared/engine";
import { m } from "../../paraglide/messages";
import { factionArt } from "../lib/cardArt";

type FactionProps = { faction?: FactionId | null };

const factionName = (faction: FactionId) => faction === "loyalist" ? m["app.faction_loyalist"]() : m["app.faction_reformist"]();

/** A player's Reformation faction in words. Renders nothing in a Classic game, like the cards below. */
export function FactionBadge({ faction }: FactionProps) {
  if (!faction) return null;
  return <span className={`faction-badge faction-badge--${faction}`}>{factionName(faction)}</span>;
}

/** The faction card as a small picture, for places where the full card does not fit. */
export function FactionThumb({ faction }: FactionProps) {
  if (!faction) return null;
  return <img className={`faction-thumb faction-thumb--${faction}`} src={factionArt(faction)} alt={factionName(faction)} draggable={false} />;
}

/** The viewer's own faction card, shaped like the influence pills it stands beside. */
export function FactionPill({ faction }: FactionProps) {
  if (!faction) return null;
  return (
    <span className={`faction-pill faction-pill--${faction}`}>
      <FactionThumb faction={faction} />
      <span aria-hidden="true">{factionName(faction)}</span>
    </span>
  );
}
