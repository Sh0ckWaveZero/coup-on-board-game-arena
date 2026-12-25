import { useEffect, useRef, useState } from "react";
import { RefreshCw, X } from "lucide-react";
import { drawShuffle, type ShuffleBag, type ShuffleChoice, type ShuffleStyle } from "../../../shared/shuffle";
import { playCue, stopShuffleSounds } from "../../audio/audio";
import { m } from "../../../paraglide/messages";
import { ModalDialog } from "../../components/ModalDialog";

const PREVIEW_PLAYERS = ["1", "2", "3", "4"].map((id) => ({ id, name: "" }));

export const shuffleStyleName = (style: ShuffleStyle): string => ({
  orbit: m["shuffle.orbit"],
  vortex: m["shuffle.vortex"],
  casino: m["shuffle.casino"],
  fan: m["shuffle.fan"],
  galaxy: m["shuffle.galaxy"],
  infinity: m["shuffle.infinity"],
  clash: m["shuffle.clash"],
  ritual: m["shuffle.ritual"],
})[style]();

/** Plays a shuffle with blank cards. Its bag is thrown away, so previews never use up a real round's turn. */
export function ShufflePreview({ choice, muted, onClose }: { choice: ShuffleChoice; muted: boolean; onClose: () => void }) {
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

  return (
    <ModalDialog className="shuffle-preview" label={m["shuffle.preview"]()} onDismiss={onClose}>
      <h2>{shuffleStyleName(round.style)}</h2>
      <div className="deck-stage-3d" ref={stageRef} aria-hidden="true" />
      <div className="shuffle-preview__actions">
        <button type="button" className="button button--quiet" disabled={playing} onClick={replay}>
          <RefreshCw size={15} /> {choice === "random" ? m["shuffle.preview_next"]() : m["shuffle.preview_again"]()}
        </button>
        <button type="button" className="button button--primary" onClick={onClose}>
          <X size={15} /> {m["shuffle.preview_close"]()}
        </button>
      </div>
    </ModalDialog>
  );
}
