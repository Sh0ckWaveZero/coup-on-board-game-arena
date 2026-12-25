import { useState } from "react";
import { drawShuffle, parseShuffleBag, parseShuffleChoice, type ShuffleBag, type ShuffleChoice } from "../../../shared/shuffle";

/** This device's shuffle setting. "off" skips the animation here and is never sent to a room. */
export type ShuffleSetting = ShuffleChoice | "off";

function storedShuffleSetting(): ShuffleSetting {
  const saved = localStorage.getItem("court-shuffle");
  return saved === "off" ? saved : parseShuffleChoice(saved);
}

function storedShuffleBag(): ShuffleBag {
  try {
    return parseShuffleBag(JSON.parse(localStorage.getItem("court-shuffle-bag") ?? "null"));
  } catch {
    return parseShuffleBag(null);
  }
}

/** Draws the next deal's animation. With the animation off nothing is shown, so nothing is drawn from the bag either. */
export function drawStoredShuffle(setting: ShuffleSetting) {
  if (setting === "off") return undefined;
  const shuffle = drawShuffle(setting, storedShuffleBag());
  localStorage.setItem("court-shuffle-bag", JSON.stringify(shuffle.bag));
  return shuffle.style;
}

export function useShuffleSetting() {
  const [shuffleSetting, setShuffleState] = useState(storedShuffleSetting);
  const [showShufflePreview, setShowShufflePreview] = useState(false);
  const shuffleChoice: ShuffleChoice = shuffleSetting === "off" ? "random" : shuffleSetting;
  const setShuffleSetting = (value: string) => {
    const next: ShuffleSetting = value === "off" ? value : parseShuffleChoice(value);
    localStorage.setItem("court-shuffle", next);
    setShuffleState(next);
  };
  return { shuffleSetting, setShuffleSetting, showShufflePreview, setShowShufflePreview, shuffleChoice };
}
