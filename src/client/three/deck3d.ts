import { Euler, PerspectiveCamera, Scene, Vector3 } from "three";
import { CSS3DObject, CSS3DRenderer } from "three/addons/renderers/CSS3DRenderer.js";
import { FAN_CLOSE_BEATS, FAN_OPEN_BEATS, type ShuffleStyle } from "../../shared/shuffle";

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

/** Settling time after the viewer's cards finish lifting, before the reveal. */
const DEAL_END_PADDING_SECONDS = 0.1;
const PICKUP_OFFSET = 96;
/** How far the viewer's cards rise toward the camera, as a share of the stage height. */
const PICKUP_DEPTH = 0.24;
const PICKUP_SIZE = 1.18;

export const SPIN_START_SECONDS = 1.45;
const SPIN_SECONDS = DEAL_START_SECONDS - SPIN_START_SECONDS;
/** Time each style takes to grow out of the pile, and again to fold back into it. */
const SPIN_BLEND_SECONDS = 0.3125;

export const CAMERA_FOV_DEGREES = 40;
const HALF_FOV_TANGENT = Math.tan((CAMERA_FOV_DEGREES / 2) * (Math.PI / 180));
/** Distance at which one stage unit covers one pixel. */
export const cameraDistanceFor = (height: number) => height / (2 * HALF_FOV_TANGENT);

/** Cards are drawn slightly under their CSS size until they lift into the hand. */
export const CARD_SIZE = 0.9;
const STAGE_MARGIN = 8;
/** Clear space around the dealt seats. */
const SEAT_MARGIN = 16;
const MAX_SEAT_SCALE = 1.15;
/** Layouts closer in scale than this count as equal. */
const SCALE_TIE = 0.0001;
const CAMERA_NEAR = 1;
const CAMERA_FAR = 4000;
/** Used only while the stage has no measurable size. */
const FALLBACK_STAGE = { width: 720, height: 420, heightShare: 0.6 };
/** One sample per frame at 60 Hz, so the fit sees every pose a player does. */
const FIT_SAMPLE_SECONDS = 1 / 60;
const CORNERS = [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const;
const TAU = Math.PI * 2;

/** Cards fly in one after another from alternating sides. */
const ENTRY = { stagger: 0.07, seconds: 0.72, x: 210, y: -80, tilt: 1.65 };
const PILE = { stepX: 2.5, stepZ: 2, fanTilt: 0.045 };
/** Tilt of each card in a dealt pair, mirrored between the two. */
const PAIR_TILT = 0.1;
/** Cards turn opaque before they finish flying in. */
const ENTRY_FADE_RATE = 1.4;

/** Where a card sits before it is scaled to the stage. Angles are radians, applied in XYZ order. */
export interface CardPose {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
}

export interface ShuffleBeat {
  /** Seconds after the spin starts. */
  at: number;
  cue: `shuffle:${ShuffleStyle}` | "shuffleSettle";
  /** Position within the style's own run of sounds: picks the pitch and the side of the table. */
  step: number;
}

interface ShuffleMotion {
  /** Offset from the card's slot in the pile, `seconds` into the spin. It fades to zero at both ends. */
  offset: (i: number, total: number, seconds: number) => Partial<CardPose>;
  beats: ShuffleBeat[];
}

const ease = (n: number) => {
  const a = Math.min(1, Math.max(0, n));
  return a * a * (3 - 2 * a);
};

const pile = (i: number, total: number) => ({
  x: (i - total / 2) * PILE.stepX,
  z: i * PILE.stepZ,
  rz: (i - total / 2) * PILE.fanTilt,
});

const lastIndex = (total: number) => Math.max(1, total - 1);
/** Alternate cards belong to opposite sides of the table. */
const sideOf = (i: number) => (i % 2 ? 1 : -1);

const beatRun = (style: ShuffleStyle, { count, from, every, firstStep = 0 }: { count: number; from: number; every: number; firstStep?: number }): ShuffleBeat[] =>
  Array.from({ length: count }, (_, i) => ({ at: from + i * every, cue: `shuffle:${style}` as const, step: firstStep + i }));
const settleBeat = (at: number): ShuffleBeat => ({ at, cue: "shuffleSettle", step: 0 });
/** When the blend back into the pile is all but done and the deck lands. */
const PILE_LANDS_SECONDS = 2.26;

// Tuning per style. Distances are stage units, angles radians, `turn` and `spin` radians per second,
// `accelerate` radians per second squared, and other times are seconds into the spin.
const ORBIT = { turn: 5.2, radiusX: 210, radiusY: 44, depth: 120, pitch: 0.24, yaw: 0.72, roll: 0.32 };
const VORTEX = {
  turn: 3.4, accelerate: 1.5, coils: 1.5,
  radius: 215, depth: 130, height: 120,
  /** Radius at the bottom of the funnel, as a share of the top. */
  neck: 0.4,
  /** Share of the funnel that has drained away by the end. */
  drained: 0.85,
  pitch: 0.3, yaw: 0.6, roll: -0.4,
};
const CASINO = {
  packetX: 130, arcHeight: 46, arcDepth: 40,
  firstRelease: 0.5, releaseSpan: 1.2, fallSeconds: 0.24,
  snaps: 13,
  /** Pause between the last card landing and the pile being squared up. */
  settleDelay: 0.08,
  pitch: -0.35, yaw: -0.45, heldRoll: 0.16, fallRoll: 0.3,
};
const FAN = {
  openAt: 0.1, openSeconds: 0.85, closeAt: 1.45, closeSeconds: 0.65,
  /** Angle from the first card to the last. */
  arc: 1.9,
  radius: 200, lift: 32,
  rippleAt: 0.85, rippleSeconds: 0.5,
  /** Ripple width: it covers 1/4 of the fan on each side of its crest. */
  rippleFalloff: 4,
  rippleReach: 26, rippleDepth: 18,
  /** Sheets are heard just after the fan starts to move. */
  openSoundDelay: 0.08, openSoundEvery: 0.08, closeSoundDelay: 0.05, closeSoundEvery: 0.065,
};
const GALAXY = {
  outer: { turn: 2.7, radius: 215, height: 62, roll: 0.28 },
  inner: { turn: -4.6, radius: 108, height: -48, roll: -0.28 },
  phaseLag: 0.5, depthRatio: 0.55, pitch: 0.2, yaw: 0.55,
};
const INFINITY = { turn: 4.2, radiusX: 205, radiusY: 58, depth: 90, pitch: 0.12, yaw: 0.5, roll: 0.42 };
const CLASH = {
  reach: 205, laneY: 30, laneZ: 60, rankSpread: 50,
  /** How far the last card trails the first, as a share of the full charge. */
  trail: 0.12,
  pitch: 0.1, yaw: -0.35, roll: 0.22,
};
const RITUAL = {
  turn: 1.6, accelerate: 0.9,
  riseAt: 0.2, riseStagger: 0.55, riseSeconds: 0.75, riseFrom: -72, riseHeight: 104,
  circleRadius: 90, radiusGain: 95, circleDepth: 50, depthGain: 55,
  bobSpeed: 5, bobHeight: 7, lyingPitch: -0.95, yaw: 0.5,
};

const MOTIONS: Record<ShuffleStyle, ShuffleMotion> = {
  orbit: {
    offset: (i, total, s) => {
      const angle = s * ORBIT.turn + (i * TAU) / total;
      return {
        x: Math.sin(angle) * ORBIT.radiusX,
        y: Math.cos(angle) * ORBIT.radiusY,
        z: Math.cos(angle) * ORBIT.depth,
        rx: ORBIT.pitch,
        ry: Math.cos(angle) * ORBIT.yaw,
        rz: Math.sin(angle) * ORBIT.roll,
      };
    },
    beats: beatRun("orbit", { count: 4, from: 0.1, every: 0.6 }),
  },
  vortex: {
    // A funnel that is wide at the top and drains into the pile.
    offset: (i, total, s) => {
      const height = i / lastIndex(total);
      const drain = 1 - VORTEX.drained * ease(s / SPIN_SECONDS);
      const angle = height * TAU * VORTEX.coils + s * VORTEX.turn + s * s * VORTEX.accelerate;
      const radius = (VORTEX.neck + (1 - VORTEX.neck) * height) * drain;
      return {
        x: Math.sin(angle) * VORTEX.radius * radius,
        y: (height - 0.5) * VORTEX.height * drain,
        z: Math.cos(angle) * VORTEX.depth * radius,
        rx: VORTEX.pitch,
        ry: Math.sin(angle) * VORTEX.yaw,
        rz: Math.sin(angle) * VORTEX.roll,
      };
    },
    beats: [...beatRun("vortex", { count: 5, from: 0.1, every: 0.42 }), settleBeat(PILE_LANDS_SECONDS)],
  },
  casino: {
    // Two packets; the pile rises one card at a time from alternating sides.
    offset: (i, total, s) => {
      const side = sideOf(i);
      const releasedAt = CASINO.firstRelease + (CASINO.releaseSpan * i) / lastIndex(total);
      const release = ease((s - releasedAt) / CASINO.fallSeconds);
      const held = 1 - release;
      const arc = Math.sin(release * Math.PI);
      return {
        x: side * CASINO.packetX * held,
        y: arc * CASINO.arcHeight,
        z: arc * CASINO.arcDepth,
        rx: CASINO.pitch * held,
        ry: side * CASINO.yaw * held,
        rz: side * (CASINO.heldRoll * held + CASINO.fallRoll * arc),
      };
    },
    // Each snap lands halfway through a card's fall.
    beats: [
      ...beatRun("casino", { count: CASINO.snaps, from: CASINO.firstRelease + CASINO.fallSeconds / 2, every: CASINO.releaseSpan / (CASINO.snaps - 1) }),
      settleBeat(CASINO.firstRelease + CASINO.releaseSpan + CASINO.fallSeconds + CASINO.settleDelay),
    ],
  },
  fan: {
    // Opens around a point below the table, ripples once, then closes.
    offset: (i, total, s) => {
      const place = i / lastIndex(total) - 0.5;
      const open = ease((s - FAN.openAt) / FAN.openSeconds) * (1 - ease((s - FAN.closeAt) / FAN.closeSeconds));
      const angle = place * FAN.arc * open;
      const crest = (s - FAN.rippleAt) / FAN.rippleSeconds - 0.5;
      const ripple = Math.max(0, 1 - Math.abs(crest - place) * FAN.rippleFalloff);
      const reach = FAN.radius + FAN.rippleReach * ripple * open;
      const slot = pile(i, total);
      return {
        x: Math.sin(angle) * reach - slot.x * open,
        y: Math.cos(angle) * reach - FAN.radius + FAN.lift * open,
        z: FAN.rippleDepth * ripple,
        rz: -angle - slot.rz * open,
      };
    },
    beats: [
      ...beatRun("fan", { count: FAN_OPEN_BEATS, from: FAN.openAt + FAN.openSoundDelay, every: FAN.openSoundEvery }),
      ...beatRun("fan", { count: FAN_CLOSE_BEATS, from: FAN.closeAt + FAN.closeSoundDelay, every: FAN.closeSoundEvery, firstStep: FAN_OPEN_BEATS }),
    ],
  },
  galaxy: {
    // Two rings tilted against each other, the inner one turning faster the other way.
    offset: (i, total, s) => {
      const ring = i % 2 === 0 ? GALAXY.outer : GALAXY.inner;
      const angle = s * ring.turn + (i * TAU) / total;
      return {
        x: Math.sin(angle) * ring.radius,
        y: Math.sin(angle + GALAXY.phaseLag) * ring.height,
        z: Math.cos(angle) * ring.radius * GALAXY.depthRatio,
        rx: GALAXY.pitch,
        ry: Math.sin(angle) * GALAXY.yaw,
        rz: ring.roll,
      };
    },
    beats: beatRun("galaxy", { count: 8, from: 0.08, every: 0.28 }),
  },
  infinity: {
    offset: (i, total, s) => {
      const angle = s * INFINITY.turn + (i * TAU) / total;
      return {
        x: Math.sin(angle) * INFINITY.radiusX,
        y: Math.sin(angle * 2) * INFINITY.radiusY,
        // Opposite depths at the crossing, so one strand passes in front of the other.
        z: Math.cos(angle) * INFINITY.depth,
        rx: INFINITY.pitch,
        ry: Math.cos(angle) * INFINITY.yaw,
        rz: Math.cos(angle * 2) * INFINITY.roll,
      };
    },
    // A card passes the crossing every half turn; two sounds per pass keep the figure flowing.
    beats: beatRun("infinity", { count: 6, from: 0.15, every: Math.PI / INFINITY.turn / 2 }),
  },
  clash: {
    // Two ranks charge through each other twice, then meet in the middle.
    offset: (i, total, s) => {
      const side = sideOf(i);
      const place = i / total;
      const charge = Math.cos(TAU * Math.min(1, s / SPIN_SECONDS + place * CLASH.trail));
      return {
        x: side * CLASH.reach * charge,
        y: side * CLASH.laneY + (place - 0.5) * CLASH.rankSpread,
        z: side * CLASH.laneZ,
        rx: CLASH.pitch,
        ry: side * CLASH.yaw * charge,
        rz: side * CLASH.roll,
      };
    },
    // The ranks cross twice per spin, half a spin apart.
    beats: [...beatRun("clash", { count: 2, from: 0.42, every: SPIN_SECONDS / 2 }), settleBeat(PILE_LANDS_SECONDS)],
  },
  ritual: {
    // Cards rise out of the circle one after another and turn upright above it.
    offset: (i, total, s) => {
      const risesAt = RITUAL.riseAt + (RITUAL.riseStagger * i) / total;
      const rise = ease((s - risesAt) / RITUAL.riseSeconds);
      const angle = s * RITUAL.turn + s * s * RITUAL.accelerate + (i * TAU) / total;
      return {
        x: Math.sin(angle) * (RITUAL.circleRadius + RITUAL.radiusGain * rise),
        y: RITUAL.riseFrom + RITUAL.riseHeight * rise + Math.sin(s * RITUAL.bobSpeed + i) * RITUAL.bobHeight * rise,
        z: Math.cos(angle) * (RITUAL.circleDepth + RITUAL.depthGain * rise),
        rx: RITUAL.lyingPitch * (1 - rise),
        ry: Math.sin(angle) * RITUAL.yaw * rise,
      };
    },
    beats: beatRun("ritual", { count: 9, from: 0.05, every: 0.25 }),
  },
};

export const shuffleBeats = (style: ShuffleStyle): readonly ShuffleBeat[] => MOTIONS[style].beats;

/** Three decimals are enough to see, and keep unchanged cards from being restyled every frame. */
const roundOpacity = (value: number) => Math.round(value * 1000) / 1000;

const entryProgress = (i: number, t: number) => ease((t - i * ENTRY.stagger) / ENTRY.seconds);

/** A card's place from the moment it flies in until the pile is ready to deal, in unscaled stage units. */
export function shufflePose(style: ShuffleStyle, i: number, total: number, t: number): CardPose {
  const entry = entryProgress(i, t);
  const wave = ease((t - SPIN_START_SECONDS) / SPIN_BLEND_SECONDS) * ease((DEAL_START_SECONDS - t) / SPIN_BLEND_SECONDS);
  const { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0 } = MOTIONS[style].offset(i, total, t - SPIN_START_SECONDS);
  const slot = pile(i, total);
  return {
    x: (1 - entry) * sideOf(i) * ENTRY.x + entry * (slot.x + x * wave),
    y: (1 - entry) * ENTRY.y + entry * y * wave,
    z: slot.z + z * wave,
    rx: rx * wave,
    ry: ry * wave,
    rz: (1 - entry) * ENTRY.tilt + slot.rz + rz * wave,
  };
}

/** Largest scale that keeps every corner of every card on stage for the whole shuffle. */
export function shuffleScale(
  style: ShuffleStyle,
  width: number,
  height: number,
  count: number,
  metrics: Pick<DealLayoutMetrics, "cardWidth" | "cardHeight">,
) {
  const cameraDistance = cameraDistanceFor(height);
  const halfWidth = Math.max(1, width / 2 - STAGE_MARGIN);
  const halfHeight = Math.max(1, height / 2 - STAGE_MARGIN);
  const right = new Vector3();
  const up = new Vector3();
  const angles = new Euler();
  let scale = Infinity;
  for (let t = 0; t <= DEAL_START_SECONDS; t += FIT_SAMPLE_SECONDS) {
    for (let i = 0; i < count; i += 1) {
      const pose = shufflePose(style, i, count, t);
      angles.set(pose.rx, pose.ry, pose.rz);
      right.set((metrics.cardWidth * CARD_SIZE) / 2, 0, 0).applyEuler(angles);
      up.set(0, (metrics.cardHeight * CARD_SIZE) / 2, 0).applyEuler(angles);
      for (const [a, b] of CORNERS) {
        const x = Math.abs(pose.x + a * right.x + b * up.x);
        const y = Math.abs(pose.y + a * right.y + b * up.y);
        const z = pose.z + a * right.z + b * up.z;
        // On screen while scale * offset * distance / (distance - scale * z) <= half.
        const needX = x * cameraDistance + halfWidth * z;
        const needY = y * cameraDistance + halfHeight * z;
        if (needX > 0) scale = Math.min(scale, (halfWidth * cameraDistance) / needX);
        if (needY > 0) scale = Math.min(scale, (halfHeight * cameraDistance) / needY);
      }
    }
  }
  return scale;
}

export function calculateDealLayout(
  playerCount: number,
  width: number,
  height: number,
  metrics: DealLayoutMetrics = DEFAULT_LAYOUT_METRICS,
): DealLayout {
  const count = Math.max(1, Math.floor(playerCount));
  const safeWidth = Math.max(1, width - 2 * SEAT_MARGIN);
  const safeHeight = Math.max(1, height - 2 * SEAT_MARGIN);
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
    const scale = Math.max(0, Math.min(MAX_SEAT_SCALE, safeWidth / gridWidth, verticalScale));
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
    if (!best || candidate.scale > best.scale + SCALE_TIE ||
      (Math.abs(candidate.scale - best.scale) <= SCALE_TIE && candidate.columns > best.columns)) {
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
    pickupStartsAt + DEAL_PICKUP_SECONDS + DEAL_END_PADDING_SECONDS,
  );

  return { allCardsSeatedAt, pickupStartsAt, completesAt };
}

function cssMetric(style: CSSStyleDeclaration, name: string, fallback: number): number {
  const value = Number.parseFloat(style.getPropertyValue(name));
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export interface DeckShuffleOptions {
  style: ShuffleStyle;
  players: DealPlayerSlot[];
  /** Seat whose cards lift toward the viewer once dealt. */
  myIndex: number;
  /** "pile" stops before dealing, for previews. */
  until?: "pile" | "hand";
  onPhaseChange?: (phase: number) => void;
  onSound: (cue: ShuffleBeat["cue"] | "deal", step: number) => void;
  onComplete: () => void;
}

export function startThreeDeckShuffle(
  node: HTMLElement,
  { style, players, myIndex, until = "hand", onPhaseChange, onSound, onComplete }: DeckShuffleOptions,
): () => void {
  const scene = new Scene();
  const camera = new PerspectiveCamera(CAMERA_FOV_DEGREES, 1, CAMERA_NEAR, CAMERA_FAR);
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

  let frame = 0;
  let w = 0;
  let h = 0;
  let layout: DealLayout;
  let pileScale = 1;
  let pickupScale = 1;
  let layoutMetrics = DEFAULT_LAYOUT_METRICS;

  function resize() {
    w = node.clientWidth || window.innerWidth || FALLBACK_STAGE.width;
    h = node.clientHeight || Math.round(window.innerHeight * FALLBACK_STAGE.heightShare) || FALLBACK_STAGE.height;
    const css = getComputedStyle(node);
    layoutMetrics = {
      cardWidth: cssMetric(css, "--deck3d-card-width", DEFAULT_LAYOUT_METRICS.cardWidth),
      cardHeight: cssMetric(css, "--deck3d-card-height", DEFAULT_LAYOUT_METRICS.cardHeight),
      pairOffset: cssMetric(css, "--deck3d-pair-offset", DEFAULT_LAYOUT_METRICS.pairOffset),
      nameWidth: cssMetric(css, "--deck3d-name-width", DEFAULT_LAYOUT_METRICS.nameWidth),
      nameGap: cssMetric(css, "--deck3d-name-gap", DEFAULT_LAYOUT_METRICS.nameGap),
      nameHeight: cssMetric(css, "--deck3d-name-height", DEFAULT_LAYOUT_METRICS.nameHeight),
      columnGap: cssMetric(css, "--deck3d-column-gap", DEFAULT_LAYOUT_METRICS.columnGap),
      rowGap: cssMetric(css, "--deck3d-row-gap", DEFAULT_LAYOUT_METRICS.rowGap),
    };
    layout = calculateDealLayout(players.length, w, h, layoutMetrics);
    pileScale = Math.min(layout.scale, shuffleScale(style, w, h, cards.length, layoutMetrics));
    node.style.setProperty("--deck3d-inverse-scale", String(1 / (layout.scale || 1)));
    camera.aspect = w / h;
    camera.position.z = cameraDistanceFor(h);
    const projection = 1 - h * PICKUP_DEPTH / camera.position.z;
    pickupScale = Math.min(
      layout.scale,
      (w - 2 * STAGE_MARGIN) * projection / (2 * PICKUP_OFFSET + layoutMetrics.cardWidth * PICKUP_SIZE),
      (h - 2 * STAGE_MARGIN) * projection / (layoutMetrics.cardHeight * PICKUP_SIZE),
    );
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }

  const observer = new ResizeObserver(resize);
  observer.observe(node);
  resize();

  node.dataset.shuffle = style;
  const start = performance.now();
  const total = cards.length;
  const timing = getDealAnimationTiming(players.length);
  const endsAt = until === "pile" ? DEAL_START_SECONDS : timing.completesAt;
  const { beats } = MOTIONS[style];
  let lastPhase = -1;
  let nextBeat = 0;
  let lastDeal = -1;

  function draw() {
    const t = Math.min((performance.now() - start) / 1000, endsAt);
    const scale = layout.scale;

    const phase = t < SPIN_START_SECONDS ? 0 : t < DEAL_START_SECONDS || until === "pile" ? 1 : t < timing.allCardsSeatedAt ? 2 : 3;
    if (phase !== lastPhase) {
      lastPhase = phase;
      node.dataset.phase = String(phase);
      onPhaseChange?.(phase);
    }
    if (phase === 1) {
      let due: ShuffleBeat | null = null;
      while (nextBeat < beats.length && beats[nextBeat].at <= t - SPIN_START_SECONDS) {
        due = beats[nextBeat];
        nextBeat += 1;
      }
      // After a stall only the latest beat sounds, not every one that was missed.
      if (due) onSound(due.cue, due.step);
    } else if (phase === 2) {
      const step = Math.floor((t - DEAL_START_SECONDS) / DEAL_PLAYER_INTERVAL_SECONDS);
      while (lastDeal < step && lastDeal + 1 < players.length) {
        lastDeal += 1;
        onSound("deal", lastDeal);
      }
    }

    cards.forEach((card, i) => {
      const entry = entryProgress(i, t);
      const dealDelay = card.seatIdx * DEAL_PLAYER_INTERVAL_SECONDS + card.cardIdx * DEAL_CARD_STAGGER_SECONDS;
      const fly = ease((t - DEAL_START_SECONDS - dealDelay) / DEAL_CARD_TRAVEL_SECONDS);
      const pick = ease((t - timing.pickupStartsAt) / DEAL_PICKUP_SECONDS);

      const pose = shufflePose(style, i, total, t);
      const seat = layout.seats[card.seatIdx];
      const cardOffsetX = card.cardIdx === 0 ? -layoutMetrics.pairOffset : layoutMetrics.pairOffset;
      const cardOffsetRot = card.cardIdx === 0 ? PAIR_TILT : -PAIR_TILT;

      const lift = card.isMine ? pick : 0;
      const finalMineX = (card.cardIdx === 0 ? -PICKUP_OFFSET : PICKUP_OFFSET) * pickupScale;

      const movingScale = pileScale * (1 - fly);
      const seatedScale = scale * fly;
      const x = (pose.x * movingScale + (seat.x + cardOffsetX) * seatedScale) * (1 - lift) + finalMineX * lift;
      const y = (pose.y * movingScale + seat.y * seatedScale) * (1 - lift);
      const z = pose.z * movingScale + lift * h * PICKUP_DEPTH;

      card.obj.position.set(x, y, z);
      card.obj.rotation.set(
        pose.rx,
        pose.ry,
        (1 - fly) * pose.rz + fly * cardOffsetRot * (1 - lift),
      );
      card.obj.scale.setScalar((movingScale + seatedScale) * CARD_SIZE * (1 - lift) + pickupScale * PICKUP_SIZE * lift);
      const nextOpacity = roundOpacity(card.isMine ? Math.min(1, entry * ENTRY_FADE_RATE) : Math.max(0, Math.min(1, entry * ENTRY_FADE_RATE) * (1 - pick)));
      if (nextOpacity !== card.lastOpacity) {
        card.lastOpacity = nextOpacity;
        card.obj.element.style.opacity = String(nextOpacity);
      }
      if (card.nameEl) {
        const nextNameOpacity = roundOpacity(fly * (1 - pick));
        if (nextNameOpacity !== card.lastNameOpacity) {
          card.lastNameOpacity = nextNameOpacity;
          card.nameEl.style.opacity = String(nextNameOpacity);
        }
      }
    });

    renderer.render(scene, camera);
    if (t < endsAt) frame = requestAnimationFrame(draw);
    else onComplete();
  }

  frame = requestAnimationFrame(draw);
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    renderer.domElement.remove();
    delete node.dataset.shuffle;
    delete node.dataset.phase;
  };
}
