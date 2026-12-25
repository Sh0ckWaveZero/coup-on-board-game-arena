import { Music2, Play, Shuffle, Volume2, VolumeX } from "lucide-react";
import { m } from "../../paraglide/messages";
import { SHUFFLE_STYLES } from "../../shared/shuffle";
import { shuffleStyleName } from "../features/deal/ShufflePreview";
import { useAppView } from "./appView";
import { useAudioToggles } from "./hooks/useAudioToggles";
import { closeMenu } from "./hooks/useHeaderMenus";

export function AudioMenu() {
  const { audioMenuRef, muted, bgmEnabled } = useAppView();
  return (
    <details ref={audioMenuRef} name="topbar-menu" className="audio-settings">
      <summary className="icon-button" aria-label={m["app.audio_settings"]()} data-tooltip={m["app.audio_settings"]()}>
        {muted && !bgmEnabled ? <VolumeX size={18} /> : <Volume2 size={18} />}
      </summary>
      <div className="audio-settings__panel">
        <SoundEffectsSetting />
        <MusicSetting />
        <ShuffleSetting />
      </div>
    </details>
  );
}

function SoundEffectsSetting() {
  const { muted, sfxVolume, setSfxVolumeState } = useAppView();
  const { toggleSfx } = useAudioToggles();
  return (
    <>
      <div className="audio-settings__row">
        <div className="audio-settings__label"><Volume2 size={15} /><span id="sfx-label">{m["app.sound_effects"]()}</span></div>
        <button
          type="button"
          className="audio-settings__toggle"
          data-no-tap
          aria-pressed={!muted}
          id="sfx-toggle"
          aria-labelledby="sfx-label sfx-toggle"
          onClick={toggleSfx}
        >
          {muted ? m["app.off"]() : m["app.on"]()}
        </button>
      </div>
      <input
        type="range"
        min="0"
        max="100"
        value={sfxVolume}
        aria-label={m["app.sound_effects_volume"]()}
        onChange={(event) => setSfxVolumeState(Number(event.target.value))}
      />
    </>
  );
}

function MusicSetting() {
  const { bgmEnabled, bgmVolume, setBgmVolumeState, bgmTheme, setBgmThemeState } = useAppView();
  const { toggleBgm } = useAudioToggles();
  return (
    <>
      <div className="audio-settings__row">
        <div className="audio-settings__label"><Music2 size={15} /><span id="bgm-label">{m["app.ambient_music"]()}</span></div>
        <button
          type="button"
          className="audio-settings__toggle"
          aria-pressed={bgmEnabled}
          id="bgm-toggle"
          aria-labelledby="bgm-label bgm-toggle"
          onClick={toggleBgm}
        >
          {bgmEnabled ? m["app.on"]() : m["app.off"]()}
        </button>
      </div>
      <input
        type="range"
        min="0"
        max="100"
        value={bgmVolume}
        aria-label={m["app.ambient_music_volume"]()}
        onChange={(event) => setBgmVolumeState(Number(event.target.value))}
      />
      <div className="audio-settings__themes" role="group" aria-label={m["app.ambient_theme"]()}>
        <button
          type="button"
          className="audio-settings__toggle"
          aria-pressed={bgmTheme === "court"}
          onClick={() => setBgmThemeState("court")}
        >
          {m["app.bgm_theme_royal_court"]()}
        </button>
        <button
          type="button"
          className="audio-settings__toggle"
          aria-pressed={bgmTheme === "space"}
          onClick={() => setBgmThemeState("space")}
        >
          {m["app.bgm_theme_space"]()}
        </button>
      </div>
    </>
  );
}

function ShuffleSetting() {
  const { audioMenuRef, roomId, isHost, reduceMotion, shuffleSetting, setShuffleSetting, setShowShufflePreview } = useAppView();
  // In a room the host picks the style, so guests only turn the animation on or off.
  const choosesStyle = !roomId || isHost;
  return (
    <div className="audio-settings__shuffle">
      <label className="audio-settings__label" htmlFor="shuffle-setting"><Shuffle size={15} /><span>{m["shuffle.setting"]()}</span></label>
      <select
        id="shuffle-setting"
        value={!choosesStyle && shuffleSetting !== "off" ? "random" : shuffleSetting}
        aria-describedby={roomId ? "shuffle-setting-note" : undefined}
        onChange={(event) => setShuffleSetting(event.target.value)}
      >
        <option value="random">{!choosesStyle ? m["shuffle.host_choice"]() : m["app.random"]()}</option>
        {choosesStyle && SHUFFLE_STYLES.map((style) => <option key={style} value={style}>{shuffleStyleName(style)}</option>)}
        <option value="off">{m["app.off"]()}</option>
      </select>
      {choosesStyle && (
        <button
          type="button"
          className="audio-settings__toggle"
          disabled={reduceMotion || shuffleSetting === "off"}
          onClick={() => {
            closeMenu(audioMenuRef.current);
            setShowShufflePreview(true);
          }}
        >
          <Play size={12} /> {m["shuffle.preview"]()}
        </button>
      )}
      {(roomId || reduceMotion) && <p id="shuffle-setting-note" className="field-hint">{shuffleNote(reduceMotion, isHost)}</p>}
    </div>
  );
}

function shuffleNote(reduceMotion: boolean, isHost: boolean) {
  if (reduceMotion) return m["shuffle.reduced_note"]();
  return isHost ? m["shuffle.host_note"]() : m["shuffle.guest_note"]();
}
