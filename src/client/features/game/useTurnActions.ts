import {
  ACTIONS,
  answerChallenge,
  chooseInfluence,
  chooseExamineCard,
  chooseStartingFaction,
  completeExamine,
  completeExchange,
  respondBlock,
  respondChallenge,
  respondEmbezzle,
  submitAction,
  type GameState,
  type GameView,
  type RoleId,
} from "../../../shared/engine";
import { useAppView } from "../../app/appView";
import { LOCAL_ID } from "../../app/model";
import type { CueKind } from "../../audio/audio";
import type { TurnModal } from "../turn/TurnModal";

type TurnActions = Pick<Parameters<typeof TurnModal>[0],
  | "onDeclare" | "onBlock" | "onChallenge" | "onChooseFaction" | "onEmbezzleResponse" | "onProve"
  | "onLoseInfluence" | "onExchange" | "onExamineSelect" | "onExamine">;

/** Every move the turn dialog can make: counts it in the match stats, then sends it to the room or the local engine. */
export function useTurnActions(game: GameView): TurnActions {
  const { roomId, myId, setSelectedTarget, matchDeltaRef, activeBluffRef, activeChallengeRef, runSoloStep, sendRoom } = useAppView();
  const hand = game.players.find((p) => p.id === myId);

  /** Counts a claimed role in the match stats, and starts tracking the bluff when the player does not hold it. */
  const trackClaim = (role: RoleId) => {
    const delta = matchDeltaRef.current;
    delta.roleClaims[role] = (delta.roleClaims[role] ?? 0) + 1;
    if (hand?.influence.some((c) => !c.faceUp && c.role === role)) return;
    delta.bluffsAttempted += 1;
    activeBluffRef.current = true;
  };
  /** Online moves go to the room; solo moves run on the local engine, with an optional sound. */
  const play = (type: string, payload: Record<string, unknown>, solo: (g: GameState) => void, cue: CueKind | null = null) => {
    if (roomId) sendRoom(type, payload);
    else runSoloStep(solo, cue);
  };

  return {
    onDeclare: (id, targetId) => {
      if (id === "coup") matchDeltaRef.current.coupsLaunched += 1;
      const role = id === "exchange" && game.reformation ? "inquisitor" : ACTIONS.find((a) => a.id === id)?.role;
      if (role) trackClaim(role);
      setSelectedTarget("");
      play("action", { action: { id, targetId } }, (g) => submitAction(g, LOCAL_ID, { id, targetId }));
    },
    onBlock: (choice, claimed) => {
      const role = claimed ?? null;
      if (choice === "block" && role) {
        matchDeltaRef.current.blocksMade += 1;
        trackClaim(role);
      }
      play("block", { choice, role }, (g) => respondBlock(g, LOCAL_ID, choice, role));
    },
    onChallenge: (decision) => {
      if (decision === "challenge") {
        matchDeltaRef.current.challengesMade += 1;
        activeChallengeRef.current = true;
      }
      play("challenge", { decision }, (g) => respondChallenge(g, LOCAL_ID, decision));
    },
    onChooseFaction: (faction) => {
      play("choose-faction", { faction }, (g) => chooseStartingFaction(g, LOCAL_ID, faction));
    },
    onEmbezzleResponse: (decision) => {
      const cue = decision === "show" ? "reveal" : null;
      play("embezzle-response", { decision }, (g) => respondEmbezzle(g, LOCAL_ID, decision), cue);
    },
    onProve: (decision, slot) => {
      const slotIndex = slot ?? null;
      play("prove", { decision, slotIndex }, (g) => answerChallenge(g, LOCAL_ID, decision, slotIndex), "reveal");
    },
    onLoseInfluence: (slotIndex) => {
      play("lose", { slotIndex }, (g) => chooseInfluence(g, LOCAL_ID, slotIndex), "reveal");
    },
    onExchange: (selection) => {
      play("exchange", { selection }, (g) => completeExchange(g, LOCAL_ID, selection));
    },
    onExamineSelect: (slotIndex) => {
      play("examine-select", { slotIndex }, (g) => chooseExamineCard(g, LOCAL_ID, slotIndex), "reveal");
    },
    onExamine: (decision) => {
      play("examine", { decision }, (g) => completeExamine(g, LOCAL_ID, decision));
    },
  };
}
