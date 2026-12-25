import { factionArt } from "../../lib/cardArt";
import type { CSSProperties } from "react";
import type { FactionId, Lang } from "../../../shared/engine";
import { holoPointerLeave, holoPointerMove } from "../../components/RoleCard";
import { factionColor } from "../../lib/theme";
import { m } from "../../../paraglide/messages";
import { useQuestionFocus } from "./useQuestionFocus";

export function FactionChoice({ lang, reduceMotion, onChooseFaction }: { lang: Lang; reduceMotion: boolean; onChooseFaction: (faction: FactionId) => void }) {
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
