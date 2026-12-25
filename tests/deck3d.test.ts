import { describe, expect, test } from "bun:test";
import { Euler, PerspectiveCamera, Vector3 } from "three";
import {
  calculateDealLayout,
  CAMERA_FOV_DEGREES,
  cameraDistanceFor,
  CARD_SIZE,
  SPIN_START_SECONDS,
  shuffleBeats,
  shufflePose,
  shuffleScale,
  DEAL_CARD_STAGGER_SECONDS,
  DEAL_CARD_TRAVEL_SECONDS,
  DEAL_PLAYER_INTERVAL_SECONDS,
  DEAL_START_SECONDS,
  getDealAnimationTiming,
} from "../src/client/three/deck3d";
import { SHUFFLE_STYLES } from "../src/shared/shuffle";

const viewports = [
  { name: "mobile", width: 390, height: 420, cardWidth: 92, cardHeight: 138 },
  { name: "desktop", width: 1280, height: 720, cardWidth: 118, cardHeight: 176 },
] as const;

describe("3D dealing layout", () => {
  for (const viewport of viewports) {
    test(`fits all 2–10 player seats and names on ${viewport.name}`, () => {
      for (let playerCount = 2; playerCount <= 10; playerCount += 1) {
        const layout = calculateDealLayout(playerCount, viewport.width, viewport.height, {
          cardWidth: viewport.cardWidth,
          cardHeight: viewport.cardHeight,
          pairOffset: 18,
          nameWidth: 150,
          nameGap: 8,
          nameHeight: 16.8,
          columnGap: 24,
          rowGap: 24,
        });
        const visibleHeight = layout.height * layout.scale;

        expect(layout.seats).toHaveLength(playerCount);
        expect(layout.scale).toBeGreaterThan(0);
        expect(layout.width * layout.scale).toBeLessThanOrEqual(viewport.width - 32 + 0.01);
        expect(visibleHeight).toBeLessThanOrEqual(viewport.height - 32 + 0.01);
        expect(new Set(layout.seats.map((seat) => `${seat.x},${seat.y}`)).size).toBe(playerCount);
        expect(Math.max(...layout.seats.map((seat) => seat.row))).toBe(layout.rows - 1);
      }
    });
  }
});

describe("3D dealing completion timing", () => {
  test("leaves time for every card to land before the viewer's cards lift and completion fires", () => {
    for (let playerCount = 2; playerCount <= 10; playerCount += 1) {
      const timing = getDealAnimationTiming(playerCount);
      const lastCardStartsAt = DEAL_START_SECONDS +
        (playerCount - 1) * DEAL_PLAYER_INTERVAL_SECONDS +
        DEAL_CARD_STAGGER_SECONDS;

      expect(timing.allCardsSeatedAt).toBeCloseTo(lastCardStartsAt + DEAL_CARD_TRAVEL_SECONDS, 8);
      expect(timing.pickupStartsAt).toBeGreaterThanOrEqual(timing.allCardsSeatedAt);
      expect(timing.completesAt).toBeGreaterThan(timing.pickupStartsAt + 1.15);
    }

    expect(getDealAnimationTiming(10).completesAt).toBeGreaterThan(7);
  });
});

/** Phone, landscape and desktop stage sizes as measured in the browser. */
const stages = [[320, 352], [390, 523], [430, 578], [844, 242], [1440, 558]] as const;

describe("shuffle animations", () => {
  for (const style of SHUFFLE_STYLES) {
    test(`${style} keeps every card corner on stage for 2–10 players`, () => {
      const corner = new Vector3();
      const angles = new Euler();
      for (const [width, height] of stages) {
        const cardWidth = width <= 620 ? 92 : 118;
        const cardHeight = width <= 620 ? 138 : 176;
        const camera = new PerspectiveCamera(CAMERA_FOV_DEGREES, width / height, 1, 4000);
        camera.position.z = cameraDistanceFor(height);
        camera.updateMatrixWorld();
        for (let players = 2; players <= 10; players += 1) {
          const count = players * 2;
          const scale = shuffleScale(style, width, height, count, { cardWidth, cardHeight });
          expect(scale).toBeGreaterThan(0.25);
          let reach = 0;
          for (let t = 0.004; t < DEAL_START_SECONDS; t += 0.023) {
            for (let i = 0; i < count; i += 1) {
              const pose = shufflePose(style, i, count, t);
              angles.set(pose.rx, pose.ry, pose.rz);
              for (const [sx, sy] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
                corner.set(sx * cardWidth * CARD_SIZE / 2, sy * cardHeight * CARD_SIZE / 2, 0).applyEuler(angles);
                corner.set(corner.x + pose.x, corner.y + pose.y, corner.z + pose.z).multiplyScalar(scale).project(camera);
                reach = Math.max(reach, Math.abs(corner.x), Math.abs(corner.y));
              }
            }
          }
          expect(reach).toBeLessThan(1);
        }
      }
    });
  }

  test("every style leaves from and returns to the same pile", () => {
    for (const style of SHUFFLE_STYLES) {
      for (let i = 0; i < 8; i += 1) {
        const end = shufflePose(style, i, 8, DEAL_START_SECONDS);
        expect(end.x).toBeCloseTo((i - 4) * 2.5, 6);
        expect([end.y, end.rx, end.ry].every((value) => Math.abs(value) < 1e-9)).toBe(true);
        expect(end.z).toBeCloseTo(i * 2, 6);
      }
    }
  });

  test("no card jumps between frames", () => {
    for (const style of SHUFFLE_STYLES) {
      for (let i = 0; i < 8; i += 1) {
        for (let t = 0; t < DEAL_START_SECONDS; t += 1 / 60) {
          const a = shufflePose(style, i, 8, t);
          const b = shufflePose(style, i, 8, t + 1 / 60);
          expect(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)).toBeLessThan(45);
        }
      }
    }
  });

  test("beats stay in order inside the spin, far enough apart to be heard", () => {
    for (const style of SHUFFLE_STYLES) {
      const at = shuffleBeats(style).map((beat) => beat.at);
      expect(at[0]).toBeGreaterThanOrEqual(0);
      expect(at[at.length - 1]).toBeLessThan(DEAL_START_SECONDS - SPIN_START_SECONDS);
      at.slice(1).forEach((time, i) => expect(time - at[i]).toBeGreaterThan(0.05));
    }
  });
});
