import { SunCoin } from "../../components/SunCoin";
import { X } from "lucide-react";
import type { GameView, Lang } from "../../../shared/engine";
import { CrestStory } from "../../components/HouseCrest";
import { ChronicleBadge } from "./ChronicleBadge";
import { classifyLog, renderLogTokens } from "../../lib/logFormat";
import { ModalDialog } from "../../components/ModalDialog";
import { m } from "../../../paraglide/messages";
import { usePlayerHistory } from "./usePlayerHistory";

interface PlayerHistoryModalProps {
  game: GameView;
  playerId: string;
  lang: Lang;
  onClose: () => void;
}

export function PlayerHistoryModal({ game, playerId, lang, onClose }: PlayerHistoryModalProps) {
  const { player, entries, turns, claims, revealed } = usePlayerHistory(game, playerId);
  if (!player) return null;

  return (
    <ModalDialog className="card-dialog-modal player-history-modal is-entering" labelledBy="player-history-title" onDismiss={onClose}>
      <button type="button" className="card-viewer__close" onClick={onClose} aria-label={m["history.close"]()}>
        <X size={20} />
      </button>
      <div className="panel-card__heading">
        <h2 id="player-history-title" className="eyebrow">{m["history.title"]({ name: player.name })}</h2>
        <span className="reference-count">{String(entries.length).padStart(2, "0")}</span>
      </div>
      <p className="player-history__summary">
        {m["history.summary"]({ coins: player.coins, revealed, total: player.influence.length, claims: claims.length })}
      </p>
      <CrestStory crest={player.crest} />
      {entries.length === 0 ? (
        <p className="player-history__empty">{m["history.empty"]()}</p>
      ) : (
        <ol role="list" className="player-history__turns">
          {turns.map(([turn, items]) => (
            <li key={turn} className="player-history__turn">
              <span className="player-history__turn-label">{m["history.turn"]({ turn: String(turn).padStart(2, "0") })}</span>
              {items.map(({ id, entry }) => {
                const { kind } = classifyLog(entry.line);
                return (
                  <p key={id} className={`chronicle-entry chronicle-entry--${kind}`}>
                    <ChronicleBadge kind={kind} line={entry.line} />
                    <span className="chronicle-text">{renderLogTokens(entry.line, lang, game.players)}</span>
                    <span className="player-history__coins">
                      <span className="visually-hidden">{m["history.coins_after"]()}</span>
                      <SunCoin size={14} />{entry.coins[playerId] ?? "–"}
                    </span>
                  </p>
                );
              })}
            </li>
          ))}
        </ol>
      )}
    </ModalDialog>
  );
}
