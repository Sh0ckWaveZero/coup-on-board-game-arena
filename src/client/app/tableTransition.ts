import type { GameView } from "../../shared/engine";
import { playCue } from "../audio/audio";
import { blockHeldOnTransition, challengeOutcomeTargetOnTransition, factionShiftsOnTransition } from "../audio/cues";
import type { ScreenPoint, ThreeFxEngine } from "../three/fx3d";

type TableTransition = ReturnType<typeof tableTransition>;

/** What changed between two views of the same game, in the terms the sounds and effects need. */
export function tableTransition(prev: GameView, game: GameView, viewer: { myId: string; isSpectator: boolean }) {
  const prevById = new Map(prev.players.map((p) => [p.id, p]));
  const reserveDelta = game.treasuryReserve - prev.treasuryReserve;
  const gainers: { id: string; diff: number }[] = [];
  const losers: { id: string; diff: number }[] = [];
  const revealedIds: string[] = [];
  const eliminatedIds = new Set<string>();

  for (const p of game.players) {
    const before = prevById.get(p.id);
    if (!before) continue;
    const diff = p.coins - before.coins;
    if (diff > 0) gainers.push({ id: p.id, diff });
    else if (diff < 0) losers.push({ id: p.id, diff: -diff });

    const prevRev = before.influence.filter((c) => c.faceUp).length;
    const nextRev = p.influence.filter((c) => c.faceUp).length;
    if (nextRev > prevRev) revealedIds.push(p.id);
    if (nextRev > prevRev && nextRev === p.influence.length) eliminatedIds.add(p.id);
  }

  const isStealTransfer = gainers.length === 1 && losers.length === 1 && gainers[0].diff === losers[0].diff;
  const prevKey = prev.pending ? `${prev.pending.actorId}:${prev.pending.action.id}:${prev.pending.action.targetId ?? ""}` : "";
  const nextKey = game.pending ? `${game.pending.actorId}:${game.pending.action.id}:${game.pending.action.targetId ?? ""}` : "";
  const newTargetedAct = game.pending?.action.targetId && nextKey !== prevKey ? game.pending : null;
  const newNonTargetClaim =
    game.pending && !game.pending.action.targetId && nextKey !== prevKey && (game.pending.action.id === "taxes" || game.pending.action.id === "exchange" || game.pending.action.id === "embezzle")
      ? game.pending
      : null;
  const newForeignAid = game.pending?.action.id === "foreignAid" && nextKey !== prevKey ? game.pending : null;
  const factionShifts = factionShiftsOnTransition(prev, game);
  const challengeVisual = challengeOutcomeTargetOnTransition(prev, game);
  const enteredExchange = game.phase === "exchange" && prev.phase !== "exchange";
  const assassinateLanded = game.phase === "loseInfluence" && prev.phase !== "loseInfluence" && game.loss?.reason === "assassinate";
  // A bluff the claimant cannot prove skips the prove phase, so its challenge only shows up in the loss.
  const caughtBluff = prev.phase === "challenge" && game.loss?.outcome === "claimantLost" && game.loss.challengerId
    ? { claimantId: game.loss.playerId, challengerId: game.loss.challengerId }
    : null;
  const newChallenge = (game.phase === "prove" || game.phase === "embezzleResponse") && prev.phase !== game.phase && game.currentChallenge ? game.currentChallenge : caughtBluff;
  const newBlockerId = game.pending?.blockerId && game.pending.blockerId !== prev.pending?.blockerId ? game.pending.blockerId : null;
  const justFinished = game.phase === "finished" && prev.phase !== "finished" && Boolean(game.winnerId);
  const challengeOutcome = game.loss?.outcome && game.loss.outcome !== prev.loss?.outcome ? game.loss.outcome : null;
  const iLost = !viewer.isSpectator && game.winnerId !== viewer.myId;
  const blockHeld = blockHeldOnTransition(prev, game);
  const turnPassedToOther =
    game.phase === "action" && game.turnNumber !== prev.turnNumber && game.currentPlayerId !== null && game.currentPlayerId !== viewer.myId && !blockHeld;
  return {
    gainers, losers, revealedIds, eliminatedIds, reserveDelta, isStealTransfer, newTargetedAct,
    newNonTargetClaim, newForeignAid, factionShifts, challengeVisual, enteredExchange, assassinateLanded,
    caughtBluff, newChallenge, newBlockerId, justFinished, challengeOutcome, iLost, blockHeld,
    turnPassedToOther,
  };
}

/** Sounds play with reduced motion too. */
export function playTransitionCues(game: GameView, change: TableTransition, muted: boolean) {
  const {
    gainers, losers, revealedIds, eliminatedIds, isStealTransfer, newTargetedAct, newNonTargetClaim,
    factionShifts, enteredExchange, assassinateLanded, caughtBluff, newChallenge, newBlockerId, justFinished,
    challengeOutcome, iLost, blockHeld, turnPassedToOther,
  } = change;
  const audibleReveals = revealedIds.filter((id) => !(assassinateLanded && game.loss?.playerId === id));
  if (audibleReveals.length > 0 && !justFinished) playCue("reveal", muted);
  if (isStealTransfer) {
    playCue("steal", muted, gainers[0].diff);
  } else {
    for (const g of gainers) playCue("coin", muted, g.diff);
    for (const l of losers) playCue("coinPay", muted, l.diff);
  }
  if (newTargetedAct) {
    if (newTargetedAct.action.id === "coup") playCue("coup", muted);
    else if (newTargetedAct.action.id === "assassinate") playCue("assassinate", muted);
    else if (newTargetedAct.action.id === "steal") playCue("stealCast", muted);
    else if (newTargetedAct.action.id === "examine") playCue("examine", muted);
  }
  if (newNonTargetClaim?.action.id === "taxes") playCue("taxClaim", muted);
  if (newNonTargetClaim?.action.id === "exchange" && !enteredExchange) playCue("exchangeClaim", muted);
  if (newNonTargetClaim?.action.id === "embezzle") playCue("embezzleClaim", muted);
  if (factionShifts.length > 0) playCue("convert", muted);
  if (enteredExchange) playCue("shuffle", muted);
  if (assassinateLanded) playCue("assassinateHit", muted);
  if (newChallenge && !caughtBluff) playCue("challenge", muted);
  // Embezzle claims having no Duke, so finding one (or conceding) exposes the claimant.
  if (challengeOutcome === "challengerLost") playCue("proven", muted);
  else if (challengeOutcome) playCue("caught", muted);
  if (newBlockerId) playCue("block", muted);
  if (blockHeld) playCue("blockHeld", muted);
  if (turnPassedToOther) playCue("turnPass", muted);
  if (justFinished) playCue(iLost ? "defeat" : "win", muted);
  else if (eliminatedIds.size > 0) playCue("eliminated", muted);
}

/** The viewer's hidden cards that were swapped for new ones, for example after proving a claim. */
export function replacedCards(prev: GameView, game: GameView, myId: string) {
  const before = prev.players.find((p) => p.id === myId);
  const after = game.players.find((p) => p.id === myId);
  if (!before || !after || prev.phase === "exchange") return [];
  const oldRoles = new Map(before.influence.map((card) => [card.index, card.role]));
  return after.influence.flatMap(({ index, faceUp, role }) => {
    const oldRole = oldRoles.get(index);
    return !faceUp && role && oldRole && role !== oldRole ? [{ slotIndex: index, role }] : [];
  });
}

function centerOf(el: Element | null): ScreenPoint | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (!r.width && !r.height) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

const pulseTimers = new WeakMap<Element, number>();

function clearPulseAfter(element: Element, cls: string, duration: number) {
  window.clearTimeout(pulseTimers.get(element));
  pulseTimers.set(element, window.setTimeout(() => {
    element.classList.remove(cls);
    pulseTimers.delete(element);
  }, duration));
}

export function spawnTransitionFx(fx: ThreeFxEngine | null, prev: GameView, game: GameView, myId: string, change: TableTransition) {
  const {
    gainers, losers, revealedIds, eliminatedIds, reserveDelta, isStealTransfer, newTargetedAct,
    newNonTargetClaim, newForeignAid, factionShifts, challengeVisual, enteredExchange, assassinateLanded,
    newChallenge, newBlockerId, justFinished, iLost, blockHeld,
  } = change;
  const treasury = centerOf(document.querySelector(".table-board"));
  const reserve = centerOf(document.querySelector("[data-treasury-reserve]"));
  const seatPt = (id: string, sub?: string) => {
    const seat = document.querySelector(`[data-seat-player="${CSS.escape(id)}"]`);
    return centerOf(sub ? seat?.querySelector(sub) ?? seat ?? null : seat);
  };
  // Phones hide the hand's coin count and show coins on the seat only.
  const handCoinPt = centerOf(document.querySelector(".hand-coins"));
  const pulseSeat = (id: string, cls: string) => {
    const seat = document.querySelector(`[data-seat-player="${CSS.escape(id)}"]`);
    if (!seat) return;
    seat.classList.remove(
      "fx-hit",
      "fx-threat",
      "fx-assassination-hit",
      "fx-gain",
      "fx-shield",
      "fx-steal-hit",
      "fx-challenger",
      "fx-challenge-hit",
      "fx-faction-loyalist",
      "fx-faction-reformist",
      "fx-proven",
      "fx-bluff-caught",
    );
    if (fx) void (seat as HTMLElement).offsetWidth;
    seat.classList.add(cls);
    const duration = cls === "fx-threat" ? 850 : cls === "fx-assassination-hit" ? 700 : cls === "fx-gain" ? 420 : 600;
    clearPulseAfter(seat, cls, duration);
  };
  const shakeBoard = (heavy = false, smoothAssassination = false) => {
    if (!fx || document.body.dataset.motion !== "full") return;
    const board = document.querySelector(".table-board");
    if (!board) return;
    board.classList.remove("fx-board-shake", "fx-board-shake-heavy", "fx-board-assassination");
    void (board as HTMLElement).offsetWidth;
    const cls = smoothAssassination ? "fx-board-assassination" : heavy ? "fx-board-shake-heavy" : "fx-board-shake";
    board.classList.add(cls);
    clearPulseAfter(board, cls, smoothAssassination ? 500 : 420);
  };

  const reservePayer = reserveDelta > 0 ? losers.find((p) => p.diff === reserveDelta) : undefined;
  const reserveTaker = reserveDelta < 0 ? gainers.find((p) => p.diff === -reserveDelta) : undefined;
  if (reserve && reservePayer) {
    const from = seatPt(reservePayer.id, ".seat-coin");
    if (from) fx?.spawnCoins(from, reserve, reserveDelta, "loss");
  }
  if (reserve && reserveTaker) {
    const to = seatPt(reserveTaker.id, ".seat-coin");
    if (to) fx?.spawnCoins(reserve, to, -reserveDelta, "gain");
  }

  for (const revId of revealedIds) {
    if (assassinateLanded && game.loss?.playerId === revId) continue;
    const pt = seatPt(revId);
    pulseSeat(revId, "fx-hit");
    if (pt) fx?.spawnAshDissolve(pt, eliminatedIds.has(revId));
  }

  if (isStealTransfer) {
    const from = seatPt(losers[0].id, ".seat-coin");
    const to = seatPt(gainers[0].id, ".seat-coin");
    if (from && to) fx?.spawnCoins(from, to, gainers[0].diff, "steal");
    if (gainers[0].id === myId && from && handCoinPt) fx?.spawnCoins(from, handCoinPt, gainers[0].diff, "steal");
    pulseSeat(gainers[0].id, "fx-gain");
    pulseSeat(losers[0].id, "fx-hit");
  } else {
    for (const g of gainers) {
      if (reserveTaker?.id === g.id) continue;
      const to = seatPt(g.id, ".seat-coin");
      if (treasury && to) fx?.spawnCoins(treasury, to, g.diff, "gain");
      if (g.id === myId && treasury && handCoinPt) fx?.spawnCoins(treasury, handCoinPt, g.diff, "gain");
      pulseSeat(g.id, "fx-gain");
    }
    for (const l of losers) {
      if (reservePayer?.id === l.id) continue;
      const from = seatPt(l.id, ".seat-coin");
      if (from && treasury) fx?.spawnCoins(from, treasury, l.diff, "loss");
    }
  }

  if (newTargetedAct && newTargetedAct.action.targetId) {
    const actId = newTargetedAct.action.id;
    const actorId = newTargetedAct.actorId;
    const targetId = newTargetedAct.action.targetId;
    const from = seatPt(actorId);
    const to = seatPt(targetId);
    const board = document.querySelector(".table-board");
    const onImpact = (run: () => void, delay: number) => {
      if (!fx) return run();
      window.setTimeout(() => {
        if (board?.isConnected && !document.body.classList.contains("reduce-motion")) run();
      }, delay);
    };
    if (actId === "coup") {
      if (from && to) fx?.spawnCoup(from, to);
      onImpact(() => {
        pulseSeat(targetId, "fx-hit");
        shakeBoard(true);
      }, 320);
    } else if (actId === "assassinate") {
      if (from && to) fx?.spawnAssassinate(from, to);
      onImpact(() => pulseSeat(targetId, "fx-threat"), 440);
    } else if (actId === "steal") {
      if (from && to) fx?.spawnSteal(from, to);
      onImpact(() => pulseSeat(targetId, "fx-steal-hit"), 180);
      onImpact(() => pulseSeat(actorId, "fx-gain"), 540);
    } else if (actId === "examine") {
      if (from && to) fx?.spawnExamine(from, to);
      else if (to) fx?.spawnRoleAura(to, 0xe69c4c);
      onImpact(() => pulseSeat(targetId, "fx-challenge-hit"), 280);
    }
  }

  if (newForeignAid) {
    const pt = seatPt(newForeignAid.actorId);
    if (pt) fx?.spawnForeignAidPulse(pt);
  }

  if (newNonTargetClaim) {
    const pt = seatPt(newNonTargetClaim.actorId);
    if (pt) {
      if (newNonTargetClaim.action.id === "embezzle") {
        if (reserve) fx?.spawnEmbezzle(reserve, pt);
        else fx?.spawnRoleAura(pt, 0xe69c4c);
      } else {
        const aura = newNonTargetClaim.action.id === "taxes" ? 0xa967d7 : 0x76b874;
        fx?.spawnRoleAura(pt, aura);
      }
    }
  }

  for (const shift of factionShifts) {
    const pt = seatPt(shift.id);
    if (pt) fx?.spawnFactionShift(pt, shift.faction);
    pulseSeat(shift.id, shift.faction === "loyalist" ? "fx-faction-loyalist" : "fx-faction-reformist");
  }

  if (enteredExchange && game.pending) {
    const pt = seatPt(game.pending.actorId);
    if (treasury && pt) fx?.spawnExchangeSwirl(treasury, pt);
    else if (pt) fx?.spawnRoleAura(pt, 0x76b874);
  }

  if (assassinateLanded && game.loss) {
    const to = seatPt(game.loss.playerId);
    if (to) fx?.spawnAssassinateSlash(to);
    pulseSeat(game.loss.playerId, "fx-assassination-hit");
    shakeBoard(false, true);
  }

  if (newChallenge) {
    const from = seatPt(newChallenge.challengerId);
    const to = seatPt(newChallenge.claimantId);
    if (from && to) fx?.spawnChallenge(from, to);
    pulseSeat(newChallenge.claimantId, "fx-challenge-hit");
    pulseSeat(newChallenge.challengerId, "fx-challenger");
  }

  if (challengeVisual) {
    const pt = seatPt(challengeVisual.playerId);
    if (challengeVisual.kind === "proven") {
      if (pt) fx?.spawnProofSeal(pt);
      pulseSeat(challengeVisual.playerId, "fx-proven");
    } else {
      if (pt) fx?.spawnBluffShatter(pt);
      pulseSeat(challengeVisual.playerId, "fx-bluff-caught");
    }
  }

  if (newBlockerId) {
    const pt = seatPt(newBlockerId);
    if (pt) fx?.spawnBlockShield(pt);
    pulseSeat(newBlockerId, "fx-shield");
  }

  if (blockHeld && prev.pending?.blockerId) {
    const pt = seatPt(prev.pending.blockerId);
    if (pt) fx?.spawnBlockHeld(pt);
    pulseSeat(prev.pending.blockerId, "fx-shield");
  }

  if (justFinished && game.winnerId) {
    const winPt = seatPt(game.winnerId);
    if (!iLost) fx?.spawnVictory(winPt);
    pulseSeat(game.winnerId, "fx-gain");
  }
}
