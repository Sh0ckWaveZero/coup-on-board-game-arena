import { describe, expect, test } from "bun:test";
import {
  calculateDealLayout,
  DEAL_CARD_STAGGER_SECONDS,
  DEAL_CARD_TRAVEL_SECONDS,
  DEAL_PLAYER_INTERVAL_SECONDS,
  DEAL_START_SECONDS,
  getDealAnimationTiming,
} from "../src/client/deck3d";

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
