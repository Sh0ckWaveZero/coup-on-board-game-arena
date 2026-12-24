import { PerspectiveCamera, Scene } from "three";
import { CSS3DObject, CSS3DRenderer } from "three/addons/renderers/CSS3DRenderer.js";

export interface DealPlayerSlot {
  id: string;
  name: string;
}

export interface DealLayoutMetrics {
  cardWidth: number;
  cardHeight: number;
  pairOffset: number;
  nameWidth: number;
  nameGap: number;
  nameHeight: number;
  columnGap: number;
  rowGap: number;
}

export interface DealSeatPosition {
  x: number;
  y: number;
  row: number;
  column: number;
}

export interface DealLayout {
  columns: number;
  rows: number;
  scale: number;
  seats: DealSeatPosition[];
  width: number;
  height: number;
}

const DEFAULT_LAYOUT_METRICS: DealLayoutMetrics = {
  cardWidth: 118,
  cardHeight: 176,
  pairOffset: 18,
  nameWidth: 150,
  nameGap: 8,
  nameHeight: 16.8,
  columnGap: 24,
  rowGap: 24,
};

export const DEAL_START_SECONDS = 3.85;
export const DEAL_CARD_TRAVEL_SECONDS = 0.95;
export const DEAL_PLAYER_INTERVAL_SECONDS = 0.13;
export const DEAL_CARD_STAGGER_SECONDS = 0.065;
export const DEAL_PICKUP_DELAY_SECONDS = 0.22;
export const DEAL_PICKUP_SECONDS = 1.15;
const DEAL_MIN_DURATION_SECONDS = 6.7;

export function calculateDealLayout(
  playerCount: number,
  width: number,
  height: number,
  metrics: DealLayoutMetrics = DEFAULT_LAYOUT_METRICS,
): DealLayout {
  const count = Math.max(1, Math.floor(playerCount));
  const safeWidth = Math.max(1, width - 32);
  const safeHeight = Math.max(1, height - 32);
  const firstColumnCount = Math.min(count, 2);
  const lastColumnCount = Math.min(count, 4);
  let best: DealLayout | null = null;

  for (let columns = firstColumnCount; columns <= lastColumnCount; columns += 1) {
    const rows = Math.ceil(count / columns);
    const cardLeft = -metrics.pairOffset - metrics.cardWidth / 2;
    const cardRight = metrics.pairOffset + metrics.cardWidth / 2;
    const nameLeft = metrics.pairOffset - metrics.nameWidth / 2;
    const nameRight = metrics.pairOffset + metrics.nameWidth / 2;
    const left = Math.min(cardLeft, nameLeft);
    const right = Math.max(cardRight, nameRight);
    const groupWidth = right - left;
    const groupCenterX = (left + right) / 2;
    const groupHeight = metrics.cardHeight + metrics.nameGap + metrics.nameHeight;
    const columnPitch = groupWidth + metrics.columnGap;
    const rowPitch = groupHeight + metrics.rowGap;
    const gridWidth = groupWidth + (columns - 1) * columnPitch;
    const verticalScale = (safeHeight - metrics.nameHeight) /
      (metrics.cardHeight + metrics.nameGap + (rows - 1) * rowPitch);
    const scale = Math.max(0, Math.min(1.15, safeWidth / gridWidth, verticalScale));
    const positions = Array.from({ length: count }, (_, seatIndex) => {
      const column = seatIndex % columns;
      const row = Math.floor(seatIndex / columns);
      const rowSeats = Math.min(columns, count - row * columns);
      const gridX = (column - (rowSeats - 1) / 2) * columnPitch;
      const gridY = ((rows - 1) / 2 - row) * rowPitch;
      const nameCenterOffsetY = (metrics.nameGap * scale + metrics.nameHeight) / (2 * scale || 1);
      return { x: gridX - groupCenterX, y: gridY + nameCenterOffsetY, row, column };
    });
    const candidate = {
      columns,
      rows,
      scale,
      seats: positions,
      width: gridWidth,
      height: (metrics.cardHeight + metrics.nameGap) + metrics.nameHeight / (scale || 1) + (rows - 1) * rowPitch,
    };

    // Keep the cards as large as possible; use more columns to break ties.
    if (!best || candidate.scale > best.scale + 0.0001 ||
      (Math.abs(candidate.scale - best.scale) <= 0.0001 && candidate.columns > best.columns)) {
      best = candidate;
    }
  }

  return best ?? {
    columns: 1,
    rows: 1,
    scale: 1,
    seats: [{ x: 0, y: 0, row: 0, column: 0 }],
    width: metrics.cardWidth,
    height: metrics.cardHeight,
  };
}

export function getDealAnimationTiming(playerCount: number) {
  const count = Math.max(1, Math.floor(playerCount));
  const lastCardStartsAt = DEAL_START_SECONDS +
    (count - 1) * DEAL_PLAYER_INTERVAL_SECONDS +
    DEAL_CARD_STAGGER_SECONDS;
  const allCardsSeatedAt = lastCardStartsAt + DEAL_CARD_TRAVEL_SECONDS;
  const pickupStartsAt = allCardsSeatedAt + DEAL_PICKUP_DELAY_SECONDS;
  const completesAt = Math.max(
    DEAL_MIN_DURATION_SECONDS,
    pickupStartsAt + DEAL_PICKUP_SECONDS + 0.1,
  );

  return { allCardsSeatedAt, pickupStartsAt, completesAt };
}

function cssMetric(style: CSSStyleDeclaration, name: string, fallback: number): number {
  const value = Number.parseFloat(style.getPropertyValue(name));
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export function startThreeDeckShuffle(
  node: HTMLElement,
  players: DealPlayerSlot[],
  myIndex: number,
  onPhaseChange: (phase: number) => void,
  onSound: (kind: "shuffle" | "deal") => void,
  onComplete: () => void,
  reduceMotion = false,
): () => void {
  const scene = new Scene();
  const camera = new PerspectiveCamera(40, 1, 1, 4000);
  const renderer = new CSS3DRenderer();
  renderer.domElement.style.position = "absolute";
  renderer.domElement.style.inset = "0";
  node.append(renderer.domElement);

  const cards: { obj: CSS3DObject; seatIdx: number; cardIdx: number; isMine: boolean; nameEl: HTMLElement | null; lastOpacity: number; lastNameOpacity: number }[] = [];
  players.forEach((player, seatIdx) => {
    for (let cardIdx = 0; cardIdx < 2; cardIdx += 1) {
      const el = document.createElement("div");
      el.className = "deck3d-card";
      const topMark = document.createElement("span");
      topMark.className = "deck3d-card__mark";
      topMark.textContent = "✦";
      const title = document.createElement("b");
      title.textContent = "COUP";
      const bottomMark = document.createElement("span");
      bottomMark.className = "deck3d-card__mark";
      bottomMark.textContent = "✦";
      el.append(topMark, title, bottomMark);
      let nameEl: HTMLElement | null = null;
      if (cardIdx === 1) {
        nameEl = document.createElement("em");
        nameEl.className = "deck3d-card__name";
        nameEl.textContent = player.name;
        el.append(nameEl);
      }
      const obj = new CSS3DObject(el);
      scene.add(obj);
      cards.push({ obj, seatIdx, cardIdx, isMine: seatIdx === myIndex, nameEl, lastOpacity: -1, lastNameOpacity: -1 });
    }
  });

  const reduce = reduceMotion;
  let frame = 0;
  let w = 0;
  let h = 0;
  let layout: DealLayout;
  let layoutMetrics = DEFAULT_LAYOUT_METRICS;

  function resize() {
    w = node.clientWidth || window.innerWidth || 720;
    h = node.clientHeight || Math.round(window.innerHeight * 0.6) || 420;
    const style = getComputedStyle(node);
    layoutMetrics = {
      cardWidth: cssMetric(style, "--deck3d-card-width", DEFAULT_LAYOUT_METRICS.cardWidth),
      cardHeight: cssMetric(style, "--deck3d-card-height", DEFAULT_LAYOUT_METRICS.cardHeight),
      pairOffset: cssMetric(style, "--deck3d-pair-offset", DEFAULT_LAYOUT_METRICS.pairOffset),
      nameWidth: cssMetric(style, "--deck3d-name-width", DEFAULT_LAYOUT_METRICS.nameWidth),
      nameGap: cssMetric(style, "--deck3d-name-gap", DEFAULT_LAYOUT_METRICS.nameGap),
      nameHeight: cssMetric(style, "--deck3d-name-height", DEFAULT_LAYOUT_METRICS.nameHeight),
      columnGap: cssMetric(style, "--deck3d-column-gap", DEFAULT_LAYOUT_METRICS.columnGap),
      rowGap: cssMetric(style, "--deck3d-row-gap", DEFAULT_LAYOUT_METRICS.rowGap),
    };
    layout = calculateDealLayout(players.length, w, h, layoutMetrics);
    node.style.setProperty("--deck3d-inverse-scale", String(1 / (layout.scale || 1)));
    camera.aspect = w / h;
    camera.position.z = h / (2 * Math.tan(Math.PI / 9));
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }

  const observer = new ResizeObserver(resize);
  observer.observe(node);
  resize();

  const ease = (n: number) => {
    const a = Math.min(1, Math.max(0, n));
    return a * a * (3 - 2 * a);
  };

  const start = performance.now();
  const total = cards.length;
  const timing = getDealAnimationTiming(players.length);
  let lastPhase = -1;
  let lastRiffle = -1;
  let lastDeal = -1;

  function draw() {
    const t = (performance.now() - start) / 1000;
    const scale = layout.scale;

    const phase = t < 1.45 ? 0 : t < DEAL_START_SECONDS ? 1 : t < timing.allCardsSeatedAt ? 2 : 3;
    if (phase !== lastPhase) {
      lastPhase = phase;
      onPhaseChange(phase);
    }
    if (phase === 1) {
      const step = Math.floor((t - 1.45) / 0.14);
      if (step > lastRiffle && step < 16) {
        lastRiffle = step;
        onSound("shuffle");
      }
    } else if (phase === 2) {
      const step = Math.floor((t - DEAL_START_SECONDS) / DEAL_PLAYER_INTERVAL_SECONDS);
      while (lastDeal < step && lastDeal + 1 < players.length) {
        lastDeal += 1;
        onSound("deal");
      }
    }

    cards.forEach((card, i) => {
      const entry = reduce ? 1 : ease((t - i * 0.07) / 0.72);
      const wave = reduce ? 0 : ease((t - 1.45) * 3.2) * ease((3.85 - t) * 3.2);
      const dealDelay = card.seatIdx * DEAL_PLAYER_INTERVAL_SECONDS + card.cardIdx * DEAL_CARD_STAGGER_SECONDS;
      const fly = reduce ? 1 : ease((t - DEAL_START_SECONDS - dealDelay) / DEAL_CARD_TRAVEL_SECONDS);
      const pick = reduce ? 0 : ease((t - timing.pickupStartsAt) / DEAL_PICKUP_SECONDS);

      const angle = (t - 1.45) * 5.2 + (i * Math.PI * 2) / total;
      const seat = layout.seats[card.seatIdx];
      const cardOffsetX = card.cardIdx === 0 ? -layoutMetrics.pairOffset : layoutMetrics.pairOffset;
      const cardOffsetRot = card.cardIdx === 0 ? 0.1 : -0.1;

      const lift = card.isMine ? pick : 0;
      const finalMineX = (card.cardIdx === 0 ? -96 : 96) * scale;

      const x =
        ((1 - entry) * (i % 2 ? 480 : -480) +
          (Math.sin(angle) * 210 * wave + (i - total / 2) * 2.5) * (1 - fly) +
          (seat.x + cardOffsetX) * fly) *
          scale *
          (1 - lift) +
        finalMineX * lift;
      const y =
        ((1 - entry) * -240 + Math.cos(angle) * 44 * wave + seat.y * fly) *
        scale *
        (1 - lift);
      const z =
        (i * 2 + Math.cos(angle) * 120 * wave) * (1 - fly) * scale +
        lift * h * 0.24;

      card.obj.position.set(x, y, z);
      card.obj.rotation.set(
        0.24 * wave,
        Math.cos(angle) * 0.72 * wave,
        (1 - entry) * 1.65 +
          (1 - fly) * (i - total / 2) * 0.045 +
          wave * 0.32 * Math.sin(angle) +
          fly * cardOffsetRot * (1 - lift),
      );
      card.obj.scale.setScalar(scale * (0.9 + lift * 0.28));
      const nextOpacity = Math.round((card.isMine ? Math.min(1, entry * 1.4) : Math.max(0, Math.min(1, entry * 1.4) * (1 - pick))) * 1000) / 1000;
      if (nextOpacity !== card.lastOpacity) {
        card.lastOpacity = nextOpacity;
        card.obj.element.style.opacity = String(nextOpacity);
      }
      if (card.nameEl) {
        const nextNameOpacity = Math.round(fly * (1 - pick) * 1000) / 1000;
        if (nextNameOpacity !== card.lastNameOpacity) {
          card.lastNameOpacity = nextNameOpacity;
          card.nameEl.style.opacity = String(nextNameOpacity);
        }
      }
    });

    renderer.render(scene, camera);
    if (t < timing.completesAt) frame = requestAnimationFrame(draw);
    else onComplete();
  }

  frame = requestAnimationFrame(draw);
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    renderer.domElement.remove();
  };
}
