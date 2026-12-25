import { ACTIONS, type ActionId, type GameView } from "../../../shared/engine";
import { MediaStrip } from "../media/MediaStrip";
import { useAppView } from "../../app/appView";
import { ToastMessage } from "../../components/ToastMessage";
import { RoomUtilities } from "../lobby/RoomUtilities";
import { GameAfkBanner, GameSpectatorBanner, GameWinnerBanner } from "./GameBanners";
import { GameDialogs, TurnReopenButton } from "./GameDialogs";
import { GameDock } from "./GameDock";
import { GameTable } from "./GameTable";
import { tableStatus } from "./tableStatus";

/** The action the seats react to. Ten coins force a Coup, whatever is selected. */
function activeAction(selected: ActionId, coins: number) {
  const id = coins >= 10 ? "coup" : selected;
  return ACTIONS.find((a) => a.id === id) ?? ACTIONS[0];
}

export function GameScreen() {
  const { screen, game } = useAppView();
  return screen === "game" && game ? <GameBoard game={game} /> : null;
}

function GameBoard({ game }: { game: GameView }) {
  const {
    chatSheetOpen, lang, roomId, myId, isSpectator, livekitEnabled, afkIds, selectedAction, unopenedSlots, media, t, isWinner, myTurn,
    handleToggleCamera, handleToggleMic,
  } = useAppView();
  const hand = game.players.find((p) => p.id === myId);
  const handCoins = hand?.coins ?? 0;
  const { winnerPlayer, iWon, endHeading, waitingPlayerId, waitingPhaseLabel, waitText, tableTurnText, liveMoveText } =
    tableStatus(game, { myId, myTurn, lang, t });
  const activeActionObj = activeAction(selectedAction, handCoins);
  const activeFactionCount = new Set(game.players.filter((p) => p.alive && p.faction).map((p) => p.faction)).size;

  return (
    <>
    <main id="main-content" inert={chatSheetOpen} className={`page-shell game-shell${!isWinner ? " game-shell--mobile-hud" : ""}`} tabIndex={-1}>
      <h1 className="visually-hidden">{isWinner ? endHeading : t("statusPlaying")}</h1>
      <ToastMessage />
      <GameSpectatorBanner />
      <GameWinnerBanner game={game} winnerPlayer={winnerPlayer} iWon={iWon} endHeading={endHeading} />
      <GameAfkBanner />

      <div className="game-layout game-layout--single">
        <section className="main-column">
          {roomId && !isSpectator && (
            <MediaStrip
              players={game.players}
              myId={myId}
              lang={lang}
              livekitEnabled={livekitEnabled}
              media={media}
              onToggleCamera={() => void handleToggleCamera()}
              onToggleMic={() => void handleToggleMic()}
            />
          )}

          <GameTable
            game={game}
            hand={hand}
            waitingPlayerId={waitingPlayerId}
            waitingPhaseLabel={waitingPhaseLabel}
            afkIdSet={new Set(afkIds)}
            activeFactionCount={activeFactionCount}
            activeActionObj={activeActionObj}
            activeActionTargetsRival={activeActionObj.kind.includes("target")}
            tableTurnText={tableTurnText}
            liveMoveText={liveMoveText}
          />

          <GameDock game={game} hand={hand} handCoins={handCoins} waitText={waitText} unopenedSlotSet={new Set(unopenedSlots)} waitingPhaseLabel={waitingPhaseLabel} />
        </section>
      </div>

      {roomId && <RoomUtilities />}

      <TurnReopenButton />
    </main>
    {/* Outside <main>, which is inert under the open phone chat: a turn can start meanwhile and must stay playable. */}
    <GameDialogs game={game} />
    </>
  );
}
