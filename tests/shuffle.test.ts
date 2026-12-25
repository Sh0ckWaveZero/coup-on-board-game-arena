import { describe, expect, test } from "bun:test";
import { drawShuffle, parseShuffleBag, parseShuffleChoice, SHUFFLE_STYLES, type ShuffleBag, type ShuffleStyle } from "../src/shared/shuffle";

const empty: ShuffleBag = { left: [], last: null };

describe("shuffle bag", () => {
  test("deals all 8 styles per bag and never repeats back to back, across bags", () => {
    for (let run = 0; run < 200; run += 1) {
      let bag = empty;
      const dealt: ShuffleStyle[] = [];
      for (let i = 0; i < 32; i += 1) {
        const next = drawShuffle("random", bag);
        // A reload between games must not change what is left.
        const saved = JSON.stringify(next.bag);
        bag = parseShuffleBag(JSON.parse(saved));
        dealt.push(next.style);
      }
      for (let start = 0; start < 32; start += 8) {
        expect([...dealt.slice(start, start + 8)].sort()).toEqual([...SHUFFLE_STYLES].sort());
      }
      dealt.slice(1).forEach((style, i) => expect(style).not.toBe(dealt[i]));
    }
  });

  test("a chosen style leaves the bag alone, and random avoids it next", () => {
    const bag: ShuffleBag = { left: ["fan", "galaxy"], last: "orbit" };
    const chosen = drawShuffle("fan", bag);
    expect(chosen).toEqual({ style: "fan", bag: { left: ["fan", "galaxy"], last: "fan" } });
    for (const roll of [0, 0.5, 0.999]) expect(drawShuffle("random", chosen.bag, () => roll).style).toBe("galaxy");
  });

  test("repeats only when nothing else is left in the bag", () => {
    expect(drawShuffle("random", { left: ["fan"], last: "fan" })).toEqual({ style: "fan", bag: { left: [], last: "fan" } });
  });

  test("damaged or missing saves fall back safely", () => {
    for (const value of [undefined, null, 7, "x", {}, { left: "fan", last: 3 }]) expect(parseShuffleBag(value)).toEqual(empty);
    expect(parseShuffleBag({ left: ["fan", "fan", "nope"], last: "nope" })).toEqual({ left: ["fan"], last: null });
    for (const value of [undefined, "off", "nope", 3]) expect(parseShuffleChoice(value)).toBe("random");
    expect(parseShuffleChoice("vortex")).toBe("vortex");
  });
});
