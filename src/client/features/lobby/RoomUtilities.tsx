import { m } from "../../../paraglide/messages";
import { Clock } from "lucide-react";
import { useAppView } from "../../app/appView";

export function RoomUtilities() {
  const { lang, matchHistory } = useAppView();
  return (
    <section className="room-utilities" aria-label={m["app.match_history_title"]()}>
      <section className="room-card room-history">
        <div className="room-card__heading">
          <div><Clock size={16} /><h2>{m["app.match_history_title"]()}</h2></div>
          <span>{matchHistory.length}</span>
        </div>
        {matchHistory.length === 0 ? (
          <p className="room-history__empty">{m["app.match_history_empty"]()}</p>
        ) : (
          <ol role="list" className="room-history__list">
            {matchHistory.slice(0, 8).map((match) => (
              <li key={`${match.round}-${match.ts}`}>
                <span className="room-history__round">{m["app.match_round"]({ round: match.round })}</span>
                <strong>{match.winnerName}</strong>
                <small>
                  {match.mode === "reformation" ? "Reformation" : "Classic"} · {m["app.match_players"]({ count: match.players })} · {m["app.match_turns"]({ count: match.turns })} · {new Date(match.ts).toLocaleDateString(lang === "th" ? "th-TH" : "en-US")}
                </small>
              </li>
            ))}
          </ol>
        )}
      </section>
    </section>
  );
}
