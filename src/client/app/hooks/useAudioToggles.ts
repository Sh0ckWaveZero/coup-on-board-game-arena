import { playCue, setBgmEnabled, setSfxVolume } from "../../audio/audio";
import { useAppView } from "../appView";

export function useAudioToggles() {
  const { setMuted, sfxVolume, bgmEnabled, setBgmOn } = useAppView();
  const toggleSfx = () => {
    setMuted((value) => {
      const next = !value;
      if (!next) {
        setSfxVolume(sfxVolume / 100);
        playCue("tap", false);
      }
      return next;
    });
  };
  const toggleBgm = () => {
    const enabled = !bgmEnabled;
    setBgmOn(enabled);
    setBgmEnabled(enabled);
  };
  return { toggleSfx, toggleBgm };
}
