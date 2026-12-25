import { useEffect, useRef, useState } from "react";
import { drawShuffle, type ShuffleBag, type ShuffleChoice } from "../../../shared/shuffle";
import { playCue, stopShuffleSounds } from "../../audio/audio";

const PREVIEW_PLAYERS = ["1", "2", "3", "4"].map((id) => ({ id, name: "" }));

/** Plays shuffles on `stageRef` with blank cards. The bag is thrown away, so previews never use up a real round's turn. */
export function useShufflePreview(choice: ShuffleChoice, muted: boolean) {
  const [round, setRound] = useState(() => {
    const first = drawShuffle(choice, { left: [], last: null });
    return { id: 0, style: first.style, bag: first.bag as ShuffleBag };
  });
  const [playing, setPlaying] = useState(true);
  const stageRef = useRef<HTMLDivElement>(null);
  const mutedRef = useRef(muted);

  useEffect(() => {
    const host = stageRef.current;
    if (!host) return;
    let cancelled = false;
    let stop: (() => void) | undefined;
    setPlaying(true);
    void import("../../three/deck3d").then(({ startThreeDeckShuffle }) => {
      if (cancelled) return;
      stop = startThreeDeckShuffle(host, {
        style: round.style,
        players: PREVIEW_PLAYERS,
        myIndex: -1,
        until: "pile",
        onSound: (cue, step) => playCue(cue, mutedRef.current, step),
        onComplete: () => setPlaying(false),
      });
    }).catch(() => { if (!cancelled) setPlaying(false); });
    return () => {
      cancelled = true;
      stop?.();
      stopShuffleSounds();
    };
  }, [round]);

  const replay = () => setRound((current) => {
    const next = drawShuffle(choice, current.bag);
    return { id: current.id + 1, style: next.style, bag: next.bag };
  });

  return { style: round.style, playing, stageRef, replay };
}
