import { Fragment } from "react";
import { m } from "../../../paraglide/messages";
import { Crown, FastForward } from "lucide-react";
import { scoreMood } from "../../audio/cues";
import { ChronicleBadge } from "./ChronicleBadge";
import { highlightLogText } from "../../lib/logFormat";
import { TreasuryReserveCard } from "../../components/RoleCard";
import { TurnTimerBadge } from "./TurnCountdown";
import { actionArt } from "../turn/actionArt";
import { allyThreat } from "../turn/allyThreat";
import { useAppView } from "../../app/appView";
import { type GameTableProps, SeatGrid } from "./SeatGrid";

const REACTION_EMOJIS = ["🤔", "😂", "😱", "🔥", "👏", "💀"] as const;

export function GameTable(props: GameTableProps) {
  const { game, tableTurnText, liveMoveText } = props;
  const { lang, reduceMotion, roomId, myId, turnDeadline, isWinner, chronicleItems } = useAppView();
  return (
    <section className="table-board" data-mood={scoreMood(game, myId)}>
      <div className={`table-board__rim${isWinner ? " table-board__rim--over" : ""}`}>
        <div className="table-board__header">
          <span className="table-board__turn">
            <Crown size={14} /> {tableTurnText}
            <TurnTimerBadge deadline={roomId && !isWinner ? turnDeadline : null} />
          </span>
          {game.reformation && <TreasuryReserveCard coins={game.treasuryReserve} lang={lang} reduceMotion={reduceMotion} />}
        </div>
        <SeatGrid {...props} />
        <div className={`table-live-banner${allyThreat(game, myId) ? " is-ally-threat" : ""}`} aria-live="polite">
          <span className="table-live-banner__dot" aria-hidden="true" />
          <span className="table-live-banner__art" aria-hidden="true">
            {game.pending && !game.pending.blockerId && !isWinner
              ? actionArt(game, game.pending.action.id)
              : <ChronicleBadge kind={isWinner ? "win" : game.pending ? "block" : chronicleItems[0]?.kind ?? "info"} line={chronicleItems[0]?.line ?? ""} />}
          </span>
          {/* Phones put the claim and the action on their own lines instead of the separator. */}
          <span className="table-live-banner__text">
            {liveMoveText.split(" · ").map((part, index) => (
              <Fragment key={part}>
                {index > 0 && <i> · </i>}
                <span>{highlightLogText(part, game.players)}</span>
              </Fragment>
            ))}
          </span>
        </div>
        <TableControls />
      </div>
    </section>
  );
}

function TableControls() {
  return (
    <div className="table-controls-row">
      <ReactionBar />
      <QuickToggles />
    </div>
  );
}

function ReactionBar() {
  const { sendReaction } = useAppView();
  return (
    <div className="reaction-bar" role="group" aria-label={m["app.send_reaction"]()}>
      {REACTION_EMOJIS.map((emoji) => (
        <button
          key={emoji}
          type="button"
          className="reaction-btn"
          onClick={() => sendReaction(emoji)}
        >
          {emoji}
        </button>
      ))}
    </div>
  );
}

function QuickToggles() {
  const { isSpectator, isWinner, roomId } = useAppView();
  if (isSpectator || isWinner) return null;
  return (
    <div className="quick-toggles">
      <AutoPassToggle />
      {!roomId && <SoloSpeedToggle />}
    </div>
  );
}

function AutoPassToggle() {
  const { autoPassChallenge, setAutoPassChallenge } = useAppView();
  return (
    <button
      type="button"
      className={"quick-toggle-pill" + (autoPassChallenge ? " is-active" : "")}
      aria-pressed={autoPassChallenge}
      onClick={() => setAutoPassChallenge((value) => !value)}
      data-tooltip={m["app.auto_pass_title"]()}
    >
      <span>{m["app.auto_pass"]()}<span aria-hidden="true">: {(autoPassChallenge ? m["app.on"]() : m["app.off"]()).toUpperCase()}</span></span>
    </button>
  );
}

function SoloSpeedToggle() {
  const { soloFastBots, setSoloFastBots } = useAppView();
  return (
    <button
      type="button"
      className={"quick-toggle-pill" + (soloFastBots ? " is-active" : "")}
      aria-pressed={soloFastBots}
      onClick={() => setSoloFastBots((value) => !value)}
      data-tooltip={m["app.fast_bots_title"]()}
    >
      <FastForward size={12} /> <span>{m["app.fast_bots"]()}<span aria-hidden="true">: {(soloFastBots ? m["app.on"]() : m["app.off"]()).toUpperCase()}</span></span>
    </button>
  );
}
