import { CourtSlider } from "../components/CourtSlider";
import { Music2, Play, Shuffle, Settings, Smartphone, Sparkles, Volume2 } from "lucide-react";
import { isGyroSupported, needsGyroPermission } from "../lib/gyro";
import { m } from "../../paraglide/messages";
import { SHUFFLE_STYLES } from "../../shared/shuffle";
import { shuffleStyleName } from "../features/deal/ShufflePreview";
import { useAppView } from "./appView";
import { useAudioToggles } from "./hooks/useAudioToggles";
import { closeMenu } from "./hooks/useHeaderMenus";

export function SettingsMenu() {
  const { audioMenuRef } = useAppView();
  return (
    <details ref={audioMenuRef} name="topbar-menu" className="audio-settings">
      <summary className="icon-button" aria-label={m["app.settings"]()} data-tooltip={m["app.settings"]()}>
        <Settings size={18} aria-hidden="true" />
      </summary>
      <div className="audio-settings__panel">
        <SoundEffectsSetting />
        <MusicSetting />
        <MotionSetting />
        <ShuffleSetting />
        <GyroSetting />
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
          aria-labelledby="sfx-label"
          onClick={toggleSfx}
        >
          {muted ? m["app.off"]() : m["app.on"]()}
        </button>
      </div>
      <CourtSlider
        name="sfxVolume"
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
          aria-labelledby="bgm-label"
          onClick={toggleBgm}
        >
          {bgmEnabled ? m["app.on"]() : m["app.off"]()}
        </button>
      </div>
      <CourtSlider
        name="bgmVolume"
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

function GyroSetting() {
  const { reduceMotion, gyroEnabled, gyroGranted, handleGyroToggle } = useAppView();
  if (!isGyroSupported()) return null;
  const needsPermission = !gyroGranted && needsGyroPermission();
  const active = !reduceMotion && gyroEnabled && !needsPermission;
  return (
    <div className="audio-settings__row settings-gyro">
      <span className="audio-settings__label"><Smartphone size={15} />{m["app.gyro"]()}</span>
      <button type="button" className="audio-settings__toggle" disabled={reduceMotion}
        aria-label={needsPermission ? m["app.gyro_enable"]() : m["app.gyro"]()}
        aria-pressed={active} onClick={() => void handleGyroToggle()}>
        {active ? m["app.on"]() : needsPermission && !reduceMotion ? m["app.gyro_enable"]() : m["app.off"]()}
      </button>
    </div>
  );
}

function MotionSetting() {
  const { motionLevel, setMotionLevel } = useAppView();
  return (
    <div className="audio-settings__shuffle">
      <span className="audio-settings__label" id="motion-level"><Sparkles size={15} />{m["app.animations"]()}</span>
      <div className="court-choices court-choices--motion" role="group" aria-labelledby="motion-level">
        {(["full", "balanced", "reduce"] as const).map(level => (
          <button type="button" key={level} aria-pressed={motionLevel === level} onClick={() => setMotionLevel(level)}>
            {level === "full" ? m["app.fx_full"]() : level === "balanced" ? m["app.fx_balanced"]() : m["app.fx_minimal"]()}
          </button>
        ))}
      </div>
    </div>
  );
}

function ShuffleSetting() {
  const { audioMenuRef, roomId, isHost, reduceMotion, shuffleSetting, setShuffleSetting, setShowShufflePreview } = useAppView();
  // In a room the host picks the style, so guests only turn the animation on or off.
  const choosesStyle = !roomId || isHost;
  const options = [
    { value: "random", label: choosesStyle ? m["app.random"]() : m["shuffle.host_choice"]() },
    ...(choosesStyle ? SHUFFLE_STYLES.map(style => ({ value: style, label: shuffleStyleName(style) })) : []),
    { value: "off", label: m["app.off"]() },
  ];
  const selected = !choosesStyle && shuffleSetting !== "off" ? "random" : shuffleSetting;
  return (
    <div className="audio-settings__shuffle">
      <span className="audio-settings__label" id="shuffle-setting"><Shuffle size={15} />{m["shuffle.setting"]()}</span>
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
      <div className="court-choices" role="group" aria-labelledby="shuffle-setting" aria-describedby={roomId || reduceMotion ? "shuffle-setting-note" : undefined}>
        {options.map(({ value, label }) => (
          <button type="button" key={value} aria-pressed={selected === value} onClick={() => setShuffleSetting(value)}>
            {label}
          </button>
        ))}
      </div>
      {(roomId || reduceMotion) && <p id="shuffle-setting-note" className="field-hint">{shuffleNote(reduceMotion, isHost)}</p>}
    </div>
  );
}

function shuffleNote(reduceMotion: boolean, isHost: boolean) {
  if (reduceMotion) return m["shuffle.reduced_note"]();
  return isHost ? m["shuffle.host_note"]() : m["shuffle.guest_note"]();
}
