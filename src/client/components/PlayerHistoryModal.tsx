import { X } from "lucide-react";
import { historyOf, type GameView, type Lang } from "../../shared/engine";
import { classifyLog, renderLogTokens } from "../logFormat";
import { ModalDialog } from "./ModalDialog";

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
  const th = lang === "th";
  const names = game.players.map((p) => p.name);
  const entries = historyOf(game.history, playerId);
  const turns: { turn: number; items: typeof entries }[] = [];
  for (const entry of entries) {
    const last = turns[turns.length - 1];
    if (last?.turn === entry.turn) last.items.push(entry);
    else turns.push({ turn: entry.turn, items: [entry] });
  }
  turns.reverse();
  const claims = game.claimHistory[playerId] ?? [];
  const revealed = player.influence.filter((card) => card.faceUp).length;

  return (
    <ModalDialog className="card-dialog-modal player-history-modal is-entering" labelledBy="player-history-title" onDismiss={onClose}>
      <button type="button" className="card-viewer__close" onClick={onClose} aria-label={th ? "ปิด" : "Close"}>
        <X size={20} />
      </button>
      <div className="panel-card__heading">
        <span id="player-history-title" className="eyebrow">
          {th ? "ประวัติของ" : "History of"} {player.name}
        </span>
        <span className="reference-count">{String(entries.length).padStart(2, "0")}</span>
      </div>
      <p className="player-history__summary">
        {th
          ? `${player.coins} เหรียญ · เปิดไพ่แล้ว ${revealed}/${player.influence.length} · อ้างบทบาท ${claims.length} ครั้ง`
          : `${player.coins} coins · ${revealed}/${player.influence.length} influence revealed · ${claims.length} role claims`}
      </p>
      {entries.length === 0 ? (
        <p className="player-history__empty">{th ? "ยังไม่มีการกระทำในเกมนี้" : "No moves yet this game."}</p>
      ) : (
        <ol className="player-history__turns">
          {turns.map(({ turn, items }) => (
            <li key={turn} className="player-history__turn">
              <span className="player-history__turn-label">{th ? "ตา" : "Turn"} {String(turn).padStart(2, "0")}</span>
              {items.map((entry, index) => {
                const { kind, tag } = classifyLog(entry.line);
                return (
                  <p key={index} className={`chronicle-entry chronicle-entry--${kind}`}>
                    <span className="chronicle-badge" aria-hidden="true">{tag}</span>
                    <span className="chronicle-text">{renderLogTokens(entry.line, lang, names)}</span>
                    <span className="player-history__coins" title={th ? "เหรียญหลังจากนี้" : "Coins after this"}>
                      {entry.coins[playerId] ?? "–"}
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
