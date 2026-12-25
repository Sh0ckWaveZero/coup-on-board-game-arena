import { SunCoin } from "../../components/SunCoin";
import { X } from "lucide-react";
import { historyOf, type GameView, type Lang } from "../../../shared/engine";
import { CrestStory } from "../../components/HouseCrest";
import { ChronicleBadge } from "./ChronicleBadge";
import { classifyLog, renderLogTokens } from "../../lib/logFormat";
import { ModalDialog } from "../../components/ModalDialog";
import { m } from "../../../paraglide/messages";

interface PlayerHistoryModalProps {
  game: GameView;
  playerId: string;
  lang: Lang;
  onClose: () => void;
}

/** What one player did this game, grouped by turn, newest first. */
export function PlayerHistoryModal({ game, playerId, lang, onClose }: PlayerHistoryModalProps) {
  const player = game.players.find((p) => p.id === playerId);
  if (!player) return null;
  const entries = historyOf(game.history, playerId);
  // History only grows, so an entry keeps its position for the whole game.
  const turns: { turn: number; items: { id: number; entry: (typeof entries)[number] }[] }[] = [];
  for (const [id, entry] of entries.entries()) {
    const last = turns[turns.length - 1];
    if (last?.turn === entry.turn) last.items.push({ id, entry });
    else turns.push({ turn: entry.turn, items: [{ id, entry }] });
  }
  turns.reverse();
  const claims = game.claimHistory[playerId] ?? [];
  const revealed = player.influence.filter((card) => card.faceUp).length;

  return (
    <ModalDialog className="card-dialog-modal player-history-modal is-entering" labelledBy="player-history-title" onDismiss={onClose}>
      <button type="button" className="card-viewer__close" onClick={onClose} aria-label={m["history.close"]()}>
        <X size={20} />
      </button>
      <div className="panel-card__heading">
        <span id="player-history-title" className="eyebrow">
          {m["history.title"]({ name: player.name })}
        </span>
        <span className="reference-count">{String(entries.length).padStart(2, "0")}</span>
      </div>
      <p className="player-history__summary">
        {m["history.summary"]({ coins: player.coins, revealed, total: player.influence.length, claims: claims.length })}
      </p>
      <CrestStory crest={player.crest} />
      {entries.length === 0 ? (
        <p className="player-history__empty">{m["history.empty"]()}</p>
      ) : (
        <ol className="player-history__turns">
          {turns.map(({ turn, items }) => (
            <li key={turn} className="player-history__turn">
              <span className="player-history__turn-label">{m["history.turn"]({ turn: String(turn).padStart(2, "0") })}</span>
              {items.map(({ id, entry }) => {
                const { kind } = classifyLog(entry.line);
                return (
                  <p key={id} className={`chronicle-entry chronicle-entry--${kind}`}>
                    <ChronicleBadge kind={kind} line={entry.line} />
                    <span className="chronicle-text">{renderLogTokens(entry.line, lang, game.players)}</span>
                    <span className="player-history__coins" title={m["history.coins_after"]()}>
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
