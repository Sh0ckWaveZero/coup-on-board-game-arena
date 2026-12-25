import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Lang } from "../../../shared/engine";
import { setBgmDuck, unlockAudio } from "../../audio/audio";
import { RULES_TRACKS, rulesAudioUrls, type RuleChapter } from "./narration";

const PLAYBACK_RATES = [1, 1.2, 1.35] as const;

export interface NarrationState {
  visibleChapters: readonly RuleChapter[];
  maxDuration: number;
  activeChapter: RuleChapter | null;
  playing: boolean;
  loading: boolean;
  currentTime: number;
  playbackRate: number;
  audioError: boolean;
  stopNarration: () => void;
  togglePlay: () => void;
  playFrom: (startSec: number) => void;
  playRuleCard: (ruleNum: string) => void;
  changePlaybackRate: () => void;
  seekTo: (seconds: number) => void;
}

export function useRulesNarration(lang: Lang, showReformationRules: boolean): NarrationState {
  const track = RULES_TRACKS[lang];
  const audioUrl = rulesAudioUrls[lang];
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const trackUrlRef = useRef(audioUrl);
  const reformationRef = useRef(showReformationRules);
  const classicEndRef = useRef(track.classicEndSec);
  useLayoutEffect(() => {
    trackUrlRef.current = audioUrl;
    reformationRef.current = showReformationRules;
    classicEndRef.current = track.classicEndSec;
  });
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [rateIdx, setRateIdx] = useState(0);
  const [audioError, setAudioError] = useState(false);

  const visibleChapters = useMemo(
    () => (showReformationRules ? track.chapters : track.chapters.filter((chapter) => chapter.startSec < track.classicEndSec)),
    [showReformationRules, track],
  );
  const maxDuration = showReformationRules
    ? track.chapters[track.chapters.length - 1].endSec
    : track.classicEndSec;
  const playbackRate = PLAYBACK_RATES[rateIdx];

  const activeChapter = useMemo(() => {
    if (!playing && currentTime <= 0.05) return null;
    return (
      visibleChapters.find((ch) => currentTime >= ch.startSec && currentTime < ch.endSec) ??
      visibleChapters[visibleChapters.length - 1]
    );
  }, [playing, currentTime, visibleChapters]);

  const stopNarration = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
    }
    setPlaying(false);
    setLoading(false);
    setBgmDuck(false);
  }, []);

  const disposerRef = useRef<(() => void) | null>(null);

  const ensureAudio = useCallback((): HTMLAudioElement => {
    if (audioRef.current) return audioRef.current;
    const audio = new Audio(trackUrlRef.current);
    audio.preload = "none";
    audio.volume = 1;
    const onWaiting = () => setLoading(true);
    const onCanPlay = () => setLoading(false);
    const onPlaying = () => {
      setLoading(false);
      setPlaying(true);
      setBgmDuck(true);
    };
    const onPause = () => {
      setPlaying(false);
      setLoading(false);
      setBgmDuck(false);
    };
    const onEnded = () => {
      setPlaying(false);
      setLoading(false);
      setCurrentTime(0);
      setBgmDuck(false);
    };
    const onError = () => {
      setAudioError(true);
      setPlaying(false);
      setLoading(false);
      setBgmDuck(false);
    };
    const onTimeUpdate = () => {
      if (!reformationRef.current && audio.currentTime >= classicEndRef.current) {
        audio.pause();
        audio.currentTime = 0;
        setCurrentTime(0);
        return;
      }
      setCurrentTime(audio.currentTime);
    };
    audio.addEventListener("waiting", onWaiting);
    audio.addEventListener("canplay", onCanPlay);
    audio.addEventListener("playing", onPlaying);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("error", onError);
    audio.addEventListener("timeupdate", onTimeUpdate);
    audioRef.current = audio;
    disposerRef.current = () => {
      audio.pause();
      audio.removeEventListener("waiting", onWaiting);
      audio.removeEventListener("canplay", onCanPlay);
      audio.removeEventListener("playing", onPlaying);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
      audio.removeEventListener("timeupdate", onTimeUpdate);
    };
    return audio;
  }, []);

  useEffect(() => () => disposerRef.current?.(), []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    return () => {
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
        audioRef.current = null;
      }
      setBgmDuck(false);
    };
  }, []);

  const requestedTime = useRef(0);
  const playFrom = useCallback((startSec: number) => {
    unlockAudio();
    setAudioError(false);
    const audio = ensureAudio();
    audio.playbackRate = playbackRate;
    const clamped = Math.max(0, Math.min(maxDuration - 0.5, startSec));
    requestedTime.current = clamped;
    const startPlay = () => {
      try {
        audio.currentTime = clamped;
        setCurrentTime(clamped);
      } catch {}
      setLoading(true);
      void audio.play().catch(() => {
        setLoading(false);
        setPlaying(false);
        setBgmDuck(false);
      });
    };
    if (audio.readyState >= 1) {
      startPlay();
    } else {
      const onMeta = () => {
        audio.removeEventListener("loadedmetadata", onMeta);
        try {
          audio.currentTime = requestedTime.current;
          setCurrentTime(requestedTime.current);
        } catch {}
      };
      audio.addEventListener("loadedmetadata", onMeta);
      setLoading(true);
      void audio.play().then(() => {
        if (requestedTime.current > 0.2 && Math.abs(audio.currentTime - requestedTime.current) > 0.8) {
          try {
            audio.currentTime = requestedTime.current;
            setCurrentTime(requestedTime.current);
          } catch {}
        }
      }).catch(() => {
        audio.removeEventListener("loadedmetadata", onMeta);
        setLoading(false);
        setPlaying(false);
        setBgmDuck(false);
      });
    }
  }, [ensureAudio, maxDuration, playbackRate]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (audio && !audio.paused) {
      stopNarration();
      return;
    }
    const resumeAt = currentTime > 0.5 && currentTime < maxDuration - 1 ? currentTime : 0;
    playFrom(resumeAt);
  }, [currentTime, maxDuration, playFrom, stopNarration]);

  const changePlaybackRate = useCallback(() => {
    setRateIdx((index) => (index + 1) % PLAYBACK_RATES.length);
  }, []);

  const playRuleCard = useCallback((ruleNum: string) => {
    const chapter = visibleChapters.find((ch) => ch.ruleNumbers.includes(ruleNum));
    if (!chapter) return;
    if (playing && activeChapter?.id === chapter.id) {
      stopNarration();
      return;
    }
    playFrom(chapter.startSec);
  }, [visibleChapters, playing, activeChapter, stopNarration, playFrom]);

  const seekTo = useCallback((seconds: number) => {
    requestedTime.current = seconds;
    setCurrentTime(seconds);
    const audio = ensureAudio();
    try {
      audio.currentTime = seconds;
    } catch {}
  }, [ensureAudio]);

  return {
    visibleChapters,
    maxDuration,
    activeChapter,
    playing,
    loading,
    currentTime,
    playbackRate,
    audioError,
    stopNarration,
    togglePlay,
    playFrom,
    playRuleCard,
    changePlaybackRate,
    seekTo,
  };
}

/** The rules dialog: which guide is shown, and its narration, which stops when the guide changes or closes. */
export function useRulesGuide(lang: Lang, initialExpansion: boolean, onClose: () => void) {
  const [showReformationRules, setGuideMode] = useState(initialExpansion);
  const narration = useRulesNarration(lang, showReformationRules);
  const { stopNarration, seekTo, playFrom } = narration;
  const selectGuide = (expanded: boolean) => {
    if (expanded === showReformationRules) return;
    stopNarration();
    seekTo(0);
    setGuideMode(expanded);
  };
  const close = useCallback(() => {
    stopNarration();
    onClose();
  }, [stopNarration, onClose]);
  const playReformationOnly = () => playFrom(RULES_TRACKS[lang].classicEndSec);
  return { narration, showReformationRules, selectGuide, playReformationOnly, close };
}
