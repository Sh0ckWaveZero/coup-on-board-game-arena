import { useEffect, useState } from "react";
import type { GameView } from "../../../shared/engine";
import { playCue, setBgmTheme, setBgmVolume, setScoreMood, setSfxVolume, type BgmTheme, type CueKind } from "../../audio/audio";
import { scoreMood } from "../../audio/cues";
import type { ScreenMode } from "../model";
import type { LiveValues } from "./useLiveValues";

function storedVolume(key: string, fallback: number): number {
  const stored = localStorage.getItem(key);
  if (stored === null) return fallback;
  const value = Number(stored);
  return Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : fallback;
}

export function useAudioSettings() {
  const [muted, setMuted] = useState<boolean>(() => localStorage.getItem("court-muted") !== "false");
  const [sfxVolume, setSfxVolumeState] = useState(() => storedVolume("court-sfx-volume", 85));
  const [bgmVolume, setBgmVolumeState] = useState(() => storedVolume("court-bgm-volume", 45));
  const [bgmEnabled, setBgmOn] = useState(false);
  const [bgmTheme, setBgmThemeState] = useState<BgmTheme>(() =>
    localStorage.getItem("court-bgm-theme") === "space" ? "space" : "court",
  );

  useEffect(() => {
    document.body.classList.toggle("sound-muted", muted);
    localStorage.setItem("court-muted", String(muted));
  }, [muted]);

  useEffect(() => {
    localStorage.setItem("court-sfx-volume", String(sfxVolume));
    setSfxVolume(muted ? 0 : sfxVolume / 100);
  }, [sfxVolume, muted]);

  useEffect(() => {
    localStorage.setItem("court-bgm-volume", String(bgmVolume));
    setBgmVolume(bgmVolume / 100);
  }, [bgmVolume]);

  useEffect(() => {
    localStorage.setItem("court-bgm-theme", bgmTheme);
    setBgmTheme(bgmTheme);
  }, [bgmTheme]);

  return {
    muted, setMuted, sfxVolume, setSfxVolumeState, bgmVolume, setBgmVolumeState, bgmEnabled, setBgmOn, bgmTheme, setBgmThemeState,
  };
}

/** The music follows how tense the table is. */
export function useScoreMood(table: { screen: ScreenMode; game: GameView | null; dealActive: boolean }, myId: string) {
  const { screen, game, dealActive } = table;
  const mood = screen === "game" && game && !dealActive ? scoreMood(game, myId) : "calm";
  useEffect(() => {
    setScoreMood(mood);
  }, [mood]);
}

/** One tactile click sound for every interactive control. */
export function useTapSound(live: LiveValues) {
  useEffect(() => {
    const onDocumentClick = (event: MouseEvent) => {
      if (live.current.muted) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const interactive = target.closest(
        'button, summary, [role="tab"], [role="button"], .seat-card.is-targetable',
      );
      if (!interactive || interactive.closest("[data-no-tap]")) return;
      if (interactive.matches(":disabled") || interactive.getAttribute("aria-disabled") === "true") return;
      const cue: CueKind = interactive.classList.contains("button--primary") ? "tapPrimary" : "tap";
      playCue(cue, false);
    };
    document.addEventListener("click", onDocumentClick);
    return () => document.removeEventListener("click", onDocumentClick);
  }, [live]);
}
