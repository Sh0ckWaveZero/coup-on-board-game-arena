import { SunCoin } from "../../components/SunCoin";
import { HouseCrest } from "../../components/HouseCrest";
import type { CSSProperties } from "react";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { type ActionId, type GameView, STEAL_LIMIT } from "../../../shared/engine";
import { playerColor } from "../../lib/theme";
import { m } from "../../../paraglide/messages";
import type { ActionPanelProps } from "./ActionPanel";
import { actionTiles, courtArtwork } from "./actionArt";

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
          const faction = rival.faction === "loyalist" ? m["app.faction_loyalist"]() : m["app.faction_reformist"]();
          const left = rival.influence.filter((card) => !card.faceUp).length;
          const picked = rival.id === validTarget;
          return (
            <button key={rival.id} type="button" className={`target-pill${picked ? " is-selected" : ""}`}
              style={{ "--player-color": playerColor(rival.crest) } as CSSProperties}
              aria-pressed={picked} onClick={() => onSelectTarget(rival.id)}>
              {picked && <Check className="target-check" size={18} aria-hidden="true" />}
              <HouseCrest crest={rival.crest} damaged={left < rival.influence.length} winner={false} />
              <strong>
                {rival.name} {rival.faction && <span className={`faction-dot faction-dot--${rival.faction}`} title={faction} />}
                {rival.faction && <span className="visually-hidden">{faction}</span>}
              </strong>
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
