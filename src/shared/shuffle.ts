export const SHUFFLE_STYLES = ["orbit", "vortex", "casino", "fan", "galaxy", "infinity", "clash", "ritual"] as const;
export type ShuffleStyle = (typeof SHUFFLE_STYLES)[number];
/** What a table asks for. Turning the animation off is each viewer's own choice, so it never reaches a room. */
export type ShuffleChoice = ShuffleStyle | "random";

/** Royal Fan sounds one sheet per beat, first opening and then closing. The motion and its audio both count these. */
export const FAN_OPEN_BEATS = 10;
export const FAN_CLOSE_BEATS = 9;

/** Deals every style once before any repeats. Unrelated to the influence deck. */
export interface ShuffleBag {
  left: ShuffleStyle[];
  last: ShuffleStyle | null;
}

export const isShuffleStyle = (value: unknown): value is ShuffleStyle =>
  (SHUFFLE_STYLES as readonly unknown[]).includes(value);

export const parseShuffleChoice = (value: unknown): ShuffleChoice => (isShuffleStyle(value) ? value : "random");

/** Accepts anything a save file might hold; unknown or repeated styles are dropped. */
export function parseShuffleBag(value: unknown): ShuffleBag {
  const saved = (value && typeof value === "object" ? value : {}) as { left?: unknown; last?: unknown };
  return {
    left: Array.isArray(saved.left) ? [...new Set(saved.left.filter(isShuffleStyle))] : [],
    last: isShuffleStyle(saved.last) ? saved.last : null,
  };
}

export function drawShuffle(
  choice: ShuffleChoice,
  bag: ShuffleBag,
  random: () => number = Math.random,
): { style: ShuffleStyle; bag: ShuffleBag } {
  if (choice !== "random") return { style: choice, bag: { left: bag.left, last: choice } };
  const left: ShuffleStyle[] = bag.left.length > 0 ? bag.left : [...SHUFFLE_STYLES];
  const fresh = left.filter((style) => style !== bag.last);
  const pool = fresh.length > 0 ? fresh : left;
  const style = pool[Math.floor(random() * pool.length)];
  return { style, bag: { left: left.filter((item) => item !== style), last: style } };
}
