import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw, Volume2, X } from "lucide-react";
import { setBgmDuck, unlockAudio } from "../audio";
import type { Lang } from "../../shared/engine";
import { ModalDialog } from "./ModalDialog";

import rulesEnAudioAsset from "../assets/rules-en.mp3";
import rulesThAudioAsset from "../assets/rules-th.mp3";

const rulesAudioUrls: Record<Lang, string> = {
  th: new URL(rulesThAudioAsset, import.meta.url).href,
  en: new URL(rulesEnAudioAsset, import.meta.url).href,
};

interface RuleChapter {
  id: string;
  ruleNumbers: readonly string[];
  title: string;
  startSec: number;
  endSec: number;
}

interface RuleItem { num: string; title: string; body: string }

const RULES_TRACKS: Record<Lang, { classicEndSec: number; chapters: readonly RuleChapter[] }> = {
  th: {
    classicEndSec: 150.66,
    chapters: [
      { id: "overview", ruleNumbers: [], title: "ภาพรวม & เป้าหมาย", startSec: 0, endSec: 25.02 },
      { id: "actions", ruleNumbers: ["01"], title: "01 · การกระทำ & บทบาท", startSec: 25.02, endSec: 77.55 },
      { id: "bluff", ruleNumbers: ["02", "03"], title: "02–03 · บลัฟ & พิสูจน์", startSec: 77.55, endSec: 118.09 },
      { id: "block", ruleNumbers: ["04"], title: "04 · บล็อกการกระทำ", startSec: 118.09, endSec: 150.66 },
      { id: "reformation", ruleNumbers: ["05", "06", "07"], title: "05–07 · ภาคเสริม Reformation", startSec: 150.66, endSec: 206.3 },
    ],
  },
  en: {
    classicEndSec: 107.73,
    chapters: [
      { id: "overview", ruleNumbers: [], title: "Overview & Goal", startSec: 0, endSec: 17.71 },
      { id: "actions", ruleNumbers: ["01"], title: "01 · Take a turn", startSec: 17.71, endSec: 58.1 },
      { id: "bluff", ruleNumbers: ["02", "03"], title: "02–03 · Bluff & Prove", startSec: 58.1, endSec: 86.7 },
      { id: "block", ruleNumbers: ["04"], title: "04 · Block an action", startSec: 86.7, endSec: 107.73 },
      { id: "reformation", ruleNumbers: ["05", "06", "07"], title: "05–07 · Reformation", startSec: 107.73, endSec: 152.58 },
    ],
  },
};

const PLAYBACK_RATES = [1, 1.2, 1.35] as const;

function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

interface RulesModalProps {
  lang: Lang;
  showReformationRules: boolean;
  closeLabel: string;
  onClose: () => void;
}

function RuleGrid({ items, playing, activeRuleNums, th, onPlay }: {
  items: RuleItem[]; playing: boolean; activeRuleNums: Set<string>; th: boolean; onPlay: (num: string) => void;
}) {
  return <div className="rule-grid">
    {items.map((item) => {
      const narrating = playing && activeRuleNums.has(item.num);
      return <article key={item.num} className={narrating ? "is-narrating" : undefined}>
        <div className="rule-card__head"><span>{item.num}</span><button type="button" className={`rule-card__speak${narrating ? " is-speaking" : ""}`} onClick={() => onPlay(item.num)} title={th ? `ฟังเสียงพากย์ข้อ ${item.num}` : `Play voiceover for rule ${item.num}`} aria-label={th ? `ฟังเสียงพากย์ข้อ ${item.num}` : `Play voiceover for rule ${item.num}`}><Volume2 size={13} /></button></div>
        <h3>{item.title}</h3><p>{item.body}</p>
      </article>;
    })}
  </div>;
}

function getRuleItems(th: boolean, showReformationRules: boolean): RuleItem[] {
  return [
    {
      num: "01",
      title: th ? "เลือกการกระทำ" : "Take a turn",
      body: th
        ? "รายได้รับ 1 เหรียญ เงินช่วยเหลือรับ 2 เหรียญ เก็บภาษีอ้าง Duke รับ 3 เหรียญ รัฐประหารจ่าย 7 เหรียญ บังคับคู่แข่งเปิดไพ่คว่ำ 1 ใบ หากเริ่มตาด้วย 10 เหรียญขึ้นไป ต้องทำรัฐประหาร"
        : "Income gives 1 coin. Foreign Aid gives 2. Tax claims Duke for 3. Coup costs 7 and forces a rival to reveal one influence. At 10+ coins, Coup is mandatory.",
    },
    {
      num: "02",
      title: th ? "อ้างหรือบลัฟ" : "Claim or bluff",
      body: th
        ? "เก็บภาษี ลอบสังหาร ขโมย และสลับไพ่ต้องอ้างบทบาท ผู้เล่นที่ยังอยู่ทุกคนท้าทายคำกล่าวอ้างหรือการบล็อกได้ ผู้ถูกท้าทายพิสูจน์ด้วยไพ่ที่ตรง หรือเลือกไม่พิสูจน์ก็ได้"
        : "Tax, Assassinate, Steal and Exchange require a character claim. Any active rival may challenge a claim or block.",
    },
    {
      num: "03",
      title: th ? "พิสูจน์คำกล่าวอ้าง" : "Prove a claim",
      body: th
        ? "เปิดไพ่ที่ตรง นำกลับเข้ากอง สับ แล้วจั่วใบใหม่ จากนั้นผู้ท้าทายต้องเลือกเปิดไพ่คว่ำ 1 ใบ หากไม่พิสูจน์ ผู้ถูกท้าทายเสียไพ่ 1 ใบ และคำกล่าวอ้างล้มเหลว"
        : "Show the matching card, shuffle it back into the deck, and draw a replacement. The challenger loses an influence. If declined, the claimant loses one and the claim fails.",
    },
    {
      num: "04",
      title: th ? "บล็อกการกระทำ" : "Block an action",
      body: th
        ? `ผู้เล่นคนใดก็ได้อ้าง Duke บล็อกเงินช่วยเหลือ เฉพาะเป้าหมายที่อ้าง Contessa บล็อกลอบสังหาร หรือ Captain / ${showReformationRules ? "Inquisitor" : "Ambassador"} บล็อกการขโมย`
        : `Any rival may claim Duke to block Foreign Aid. Only the target may claim Contessa vs Assassinate, or Captain / ${showReformationRules ? "Inquisitor" : "Ambassador"} vs Steal.`,
    },
    ...(showReformationRules ? [
      {
        num: "05",
        title: th ? "ฝ่าย Loyalist และ Reformist" : "Loyalists and Reformists",
        body: th
          ? "ผู้เล่นเริ่มก่อนเลือกฝ่าย แล้วแจกฝ่ายสลับกันตามลำดับ คุณทำรัฐประหาร ลอบสังหาร ขโมย หรือตรวจไพ่ฝ่ายเดียวกันไม่ได้ และฝ่ายเดียวกันบล็อกเงินช่วยเหลือของคุณไม่ได้ ตราบใดที่ยังมีผู้เล่นทั้งสองฝ่ายอยู่ ทุกคนยังท้าทายกันได้"
          : "The first player chooses a faction; players alternate factions in turn order. You cannot Coup, Assassinate, Steal from, or Examine your own faction, and they cannot block your Foreign Aid while both factions remain. Anyone may still challenge you.",
      },
      {
        num: "06",
        title: th ? "เปลี่ยนฝ่ายและคลังกลาง" : "Convert and Embezzle",
        body: th
          ? "จ่าย 1 เหรียญเพื่อเปลี่ยนฝ่ายตัวเอง หรือ 2 เหรียญเพื่อเปลี่ยนฝ่ายผู้เล่นอื่น เงินเข้าคลังกลาง Embezzle อ้างว่าไม่มี Duke เพื่อรับเหรียญทั้งหมด หากถูกท้าทายและมี Duke จะเสียไพ่ 1 ใบ; หากไม่มี Duke เลือกยอมเสียไพ่ หรือเปิดไพ่คว่ำทั้งหมดเพื่อสับกลับและจั่วทดแทน โดยผู้ท้าทายเสียไพ่ 1 ใบ"
          : "Pay 1 coin to convert yourself or 2 to convert another player; coins go to the Reserve. Embezzle claims you have no Duke. If challenged with the Duke, you lose an influence. Without the Duke, concede and lose one, or show and replace all hidden cards so the challenger loses one.",
      },
      {
        num: "07",
        title: "Inquisitor",
        body: th
          ? "เลือกสลับไพ่คว่ำได้ 1 ใบ หรือให้คู่แข่งฝ่ายตรงข้ามเลือกไพ่คว่ำหนึ่งใบให้ดู แล้วคุณจะสั่งให้จั่วใบใหม่แทนได้"
          : "Exchange one hidden card, or ask an opposing player to choose one hidden card for you to inspect. You may force them to draw a replacement.",
      },
    ] : []),
  ];
}

interface NarrationState {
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

function useRulesNarration(lang: Lang, showReformationRules: boolean): NarrationState {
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
    () => (showReformationRules ? track.chapters : track.chapters.slice(0, 4)),
    [showReformationRules, track],
  );
  const maxDuration = showReformationRules
    ? track.chapters[track.chapters.length - 1].endSec
    : track.classicEndSec;
  const playbackRate = PLAYBACK_RATES[rateIdx];

  const activeChapter = useMemo(() => {
    if (!playing && currentTime <= 0.05) return null;
    return (
      visibleChapters.find((ch) => currentTime >= ch.startSec - 0.15 && currentTime < ch.endSec) ??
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

  const playFrom = useCallback((startSec: number) => {
    unlockAudio();
    setAudioError(false);
    const audio = ensureAudio();
    audio.playbackRate = playbackRate;
    const clamped = Math.max(0, Math.min(maxDuration - 0.5, startSec));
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
          audio.currentTime = clamped;
          setCurrentTime(clamped);
        } catch {}
      };
      audio.addEventListener("loadedmetadata", onMeta);
      setLoading(true);
      void audio.play().then(() => {
        if (clamped > 0.2 && Math.abs(audio.currentTime - clamped) > 0.8) {
          try {
            audio.currentTime = clamped;
            setCurrentTime(clamped);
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

function narrationButtonLabel(th: boolean, loading: boolean, playing: boolean, currentTime: number): string {
  if (loading) return th ? "กำลังโหลดเสียงพากย์…" : "Loading audio…";
  if (playing) return th ? "หยุดชั่วคราว" : "Pause guide";
  if (currentTime > 0.5) return th ? "ฟังต่อ" : "Resume guide";
  return th ? "ฟังเสียงพากย์อธิบายกติกา" : "Listen to voice guide";
}

function NarrationControls({ lang, narration }: { lang: Lang; narration: NarrationState }) {
  const th = lang === "th";
  const { playing, loading, currentTime, maxDuration, playbackRate, togglePlay, playFrom, changePlaybackRate } = narration;
  return (
    <div className="rules-audio-bar__top">
      <button type="button" className={`rules-audio-btn${playing ? " is-active" : ""}`} onClick={togglePlay}>
        {playing ? <Pause size={15} /> : <Play size={15} />}
        <span>{narrationButtonLabel(th, loading, playing, currentTime)}</span>
      </button>
      <div className="rules-audio-bar__meta">
        <span className="rules-audio-bar__time">{formatClock(currentTime)} / {formatClock(maxDuration)}</span>
        <button type="button" className="rules-audio-rate" onClick={changePlaybackRate} title={th ? "ปรับความเร็วเสียงพากย์" : "Change playback speed"}>
          {playbackRate}x
        </button>
        {currentTime > 0.5 && (
          <button type="button" className="rules-audio-rate" onClick={() => playFrom(0)} aria-label={th ? "เริ่มฟังใหม่" : "Restart narration"} title={th ? "เริ่มฟังใหม่" : "Restart narration"}>
            <RotateCcw size={13} />
          </button>
        )}
      </div>
    </div>
  );
}

function NarrationChapters({ lang, narration }: { lang: Lang; narration: NarrationState }) {
  const label = lang === "th" ? "เลือกหัวข้อเสียงบรรยาย" : "Narration chapters";
  return (
    <div className="rules-audio-chapters" role="group" aria-label={label}>
      {narration.visibleChapters.map((chapter) => (
        <button
          key={chapter.id}
          type="button"
          className={`rules-chapter-pill${narration.activeChapter?.id === chapter.id ? " is-active" : ""}`}
          onClick={() => narration.playFrom(chapter.startSec)}
        >
          <Volume2 size={12} />
          <span>{chapter.title}</span>
        </button>
      ))}
    </div>
  );
}

function RulesAudioBar({ lang, narration }: { lang: Lang; narration: NarrationState }) {
  const th = lang === "th";
  const { maxDuration, playing, currentTime, audioError, seekTo } = narration;
  return (
    <section className={`rules-audio-bar${playing ? " is-playing" : ""}`} aria-label={th ? "เสียงพากย์อธิบายกติกา" : "Rules voice guide"}>
      <NarrationControls lang={lang} narration={narration} />
      <input
        type="range"
        className="rules-audio-scrub"
        min={0}
        max={maxDuration}
        step={0.25}
        value={Math.min(maxDuration, currentTime)}
        aria-label={th ? "แถบเวลาการบรรยายกติกา" : "Narration timeline"}
        onChange={(event) => seekTo(Number(event.target.value))}
      />
      <NarrationChapters lang={lang} narration={narration} />
      {audioError && <p className="rules-audio-error">{th ? "ไม่สามารถเล่นไฟล์เสียงพากย์ได้ในขณะนี้" : "Unable to play the voice guide right now."}</p>}
    </section>
  );
}

export function RulesModal({ lang, showReformationRules, closeLabel, onClose }: RulesModalProps) {
  const th = lang === "th";
  const narration = useRulesNarration(lang, showReformationRules);
  const ruleItems = getRuleItems(th, showReformationRules);
  const activeRuleNums = new Set(narration.activeChapter?.ruleNumbers ?? []);
  const handleClose = useCallback(() => {
    narration.stopNarration();
    onClose();
  }, [narration.stopNarration, onClose]);

  return (
    <ModalDialog className="card-dialog-modal rules-modal is-entering" labelledBy="rules-modal-title" onDismiss={handleClose}>
      <button type="button" className="card-viewer__close" onClick={handleClose} aria-label={closeLabel}><X size={20} /></button>
      <section className="rule-sheet">
        <p className="eyebrow">{th ? "ผู้เล่น 2–10 คน · ไพ่ในกอง 15 / 20 / 25 ใบ" : "2–10 PLAYERS · 15 / 20 / 25 COURT CARDS"}</p>
        <h2 id="rules-modal-title">{th ? "กติกาแห่งราชสำนัก" : "Rules of the court"}</h2>
        <p className="rule-lead">{th ? "เป็นผู้เล่นคนสุดท้ายที่ยังมีไพ่คว่ำเหลืออยู่ เหรียญเปิดเผยต่อทุกคน ส่วนไพ่ของคุณเป็นความลับ" : "Be the last player with face-down influence. Coins are public. Your cards are private."}</p>
        <RulesAudioBar lang={lang} narration={narration} />
        <RuleGrid items={ruleItems} playing={narration.playing} activeRuleNums={activeRuleNums} th={th} onPlay={narration.playRuleCard} />
      </section>
    </ModalDialog>
  );
}
