import { RefreshCw, X } from "lucide-react";
import type { ShuffleChoice, ShuffleStyle } from "../../../shared/shuffle";
import { m } from "../../../paraglide/messages";
import { ModalDialog } from "../../components/ModalDialog";
import { useShufflePreview } from "./useShufflePreview";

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

export function ShufflePreview({ choice, muted, onClose }: { choice: ShuffleChoice; muted: boolean; onClose: () => void }) {
  const { style, playing, stageRef, replay } = useShufflePreview(choice, muted);

  return (
    <ModalDialog className="shuffle-preview" label={m["shuffle.preview"]()} onDismiss={onClose}>
      <h2>{shuffleStyleName(style)}</h2>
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
