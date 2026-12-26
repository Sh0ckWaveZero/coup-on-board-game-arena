import { CourtSlider } from "../../components/CourtSlider";
import { Pause, Play, RotateCcw, Volume2, X } from "lucide-react";
import type { Lang } from "../../../shared/engine";
import { ModalDialog } from "../../components/ModalDialog";
import { m } from "../../../paraglide/messages";
import { NarratedRoles } from "./GalleryGuide";
import { formatClock, narrationButtonLabel, type ChapterId } from "./narration";
import { useRulesGuide, type NarrationState } from "./useRulesNarration";

interface RuleItem { num: string; title: string; body: string }

const CHAPTER_TITLES: Record<ChapterId, () => string> = {
  overview: m["rules.chapter_overview"],
  actions: m["rules.chapter_actions"],
  bluff: m["rules.chapter_bluff"],
  prove: m["rules.chapter_prove"],
  block: m["rules.chapter_block"],
  factions: m["rules.chapter_factions"],
  reserve: m["rules.chapter_reserve"],
  inquisitor: m["rules.chapter_inquisitor"],
};

interface RulesModalProps {
  lang: Lang;
  showReformationRules: boolean;
  closeLabel: string;
  onClose: () => void;
}

function RuleGrid({ items, playing, activeRule, onPlay }: {
  items: RuleItem[]; playing: boolean; activeRule?: string; onPlay: (num: string) => void;
}) {
  return <div className="rule-grid">
    {items.map((item) => {
      const current = activeRule === item.num;
      const narrating = playing && current;
      const label = narrating ? m["rules.pause_rule"]({ num: item.num }) : m["rules.play_rule"]({ num: item.num });
      return <article key={item.num} aria-current={current ? "step" : undefined} className={current ? "is-narrating" : undefined}>
        <div className="rule-card__head"><span>{item.num}{narrating && ` · ${m["rules.now_playing"]()}`}</span><button type="button" className={`rule-card__speak${narrating ? " is-speaking" : ""}`} onClick={() => onPlay(item.num)} data-tooltip={label} aria-label={label}>{narrating ? <Pause size={13} /> : <Volume2 size={13} />}</button></div>
        <h3>{item.title}</h3><p>{item.body}</p>
      </article>;
    })}
  </div>;
}

function getRuleItems(showReformationRules: boolean): RuleItem[] {
  return [
    { num: "01", title: m["rules.item_01_title"](), body: m["rules.item_01_body"]() },
    { num: "02", title: m["rules.item_02_title"](), body: m["rules.item_02_body"]() },
    { num: "03", title: m["rules.item_03_title"](), body: m["rules.item_03_body"]() },
    { num: "04", title: m["rules.item_04_title"](), body: m["rules.item_04_body"]({ blocker: showReformationRules ? "Inquisitor" : "Ambassador" }) },
    ...(showReformationRules ? [
      { num: "05", title: m["rules.item_05_title"](), body: m["rules.item_05_body"]() },
      { num: "06", title: m["rules.item_06_title"](), body: m["rules.item_06_body"]() },
      { num: "07", title: "Inquisitor", body: m["rules.item_07_body"]() },
    ] : []),
  ];
}

function NarrationControls({ lang, narration }: { lang: Lang; narration: NarrationState }) {
  const { playing, loading, currentTime, maxDuration, playbackRate, togglePlay, playFrom, changePlaybackRate } = narration;
  return (
    <div className="rules-audio-bar__top">
      <button type="button" className={`rules-audio-btn${playing ? " is-active" : ""}`} onClick={togglePlay}>
        {playing ? <Pause size={15} /> : <Play size={15} />}
        <span>{narrationButtonLabel(loading, playing, currentTime)}</span>
      </button>
      <div className="rules-audio-bar__meta">
        <span className="rules-audio-bar__time">{formatClock(currentTime)} / {formatClock(maxDuration)}</span>
        <button type="button" className="rules-audio-rate" onClick={changePlaybackRate} aria-label={`${m["rules.playback_speed"]()}: ${playbackRate}x`} data-tooltip={m["rules.playback_speed"]()}>
          {playbackRate}x
        </button>
        {currentTime > 0.5 && (
          <button type="button" className="rules-audio-rate" onClick={() => playFrom(0)} aria-label={m["rules.restart_narration"]()} data-tooltip={m["rules.restart_narration"]()}>
            <RotateCcw size={13} />
          </button>
        )}
      </div>
    </div>
  );
}

function NarrationChapters({ lang, narration }: { lang: Lang; narration: NarrationState }) {
  const label = m["rules.narration_chapters"]();
  return (
    <div className="rules-audio-chapters" role="group" aria-label={label}>
      {narration.visibleChapters.map((chapter) => (
        <button
          key={chapter.id}
          aria-current={narration.activeChapter?.id === chapter.id ? "step" : undefined}
          type="button"
          className={`rules-chapter-pill${narration.activeChapter?.id === chapter.id ? " is-active" : ""}`}
          onClick={() => narration.playFrom(chapter.startSec)}
        >
          <Volume2 size={12} />
          <span>{CHAPTER_TITLES[chapter.id]()}</span>
        </button>
      ))}
    </div>
  );
}

function RulesAudioBar({ lang, narration }: { lang: Lang; narration: NarrationState }) {
  const { maxDuration, playing, currentTime, audioError, seekTo } = narration;
  return (
    <section className={`rules-audio-bar${playing ? " is-playing" : ""}`} aria-label={m["rules.voice_guide"]()}>
      <NarrationControls lang={lang} narration={narration} />
      <CourtSlider
        className="rules-audio-scrub"
        name="narrationTime"
        max={maxDuration}
        step={0.25}
        value={Math.min(maxDuration, currentTime)}
        aria-label={m["rules.narration_timeline"]()}
        aria-valuetext={m["rules.time_of"]({ current: formatClock(Math.min(maxDuration, currentTime)), total: formatClock(maxDuration) })}
        onChange={(event) => seekTo(Number(event.target.value))}
      />
      <NarrationChapters lang={lang} narration={narration} />
      {audioError && <p className="rules-audio-error" role="alert">{m["rules.audio_error"]()}</p>}
    </section>
  );
}

export function RulesModal({ lang, showReformationRules: initialExpansion, closeLabel, onClose }: RulesModalProps) {
  const { narration, showReformationRules, selectGuide, playReformationOnly, close } = useRulesGuide(lang, initialExpansion, onClose);
  const ruleItems = getRuleItems(showReformationRules);
  const activeRule = narration.activeChapter?.ruleNumbers[0];

  return (
    <ModalDialog className="card-dialog-modal rules-modal is-entering" labelledBy="rules-modal-title" onDismiss={close}>
      <button type="button" className="card-viewer__close" onClick={close} aria-label={closeLabel}><X size={20} /></button>
      {(narration.playing || narration.currentTime > 0) && <NarratedRoles lang={lang} seconds={narration.playing ? narration.currentTime : -1} />}
      <section className="rule-sheet">
        <p className="eyebrow">{m["rules.eyebrow"]()}</p>
        <h2 id="rules-modal-title">{m["rules.title"]()}</h2>
        <p className="rule-lead">{m["rules.lead"]()}</p>
        <div className="choice-pills rules-guide-mode" role="group" aria-label={m["rules.choose_guide"]()}>
          <button type="button" className={`choice-pill${showReformationRules ? "" : " is-selected"}`} aria-pressed={!showReformationRules} onClick={() => selectGuide(false)}>Classic</button>
          <button type="button" className={`choice-pill${showReformationRules ? " is-selected" : ""}`} aria-pressed={showReformationRules} onClick={() => selectGuide(true)}>Reformation</button>
          {showReformationRules && (
            <button type="button" className="choice-pill" onClick={playReformationOnly}>
              <Play size={14} /> {m["rules.reformation_only"]()}
            </button>
          )}
        </div>
        <RulesAudioBar lang={lang} narration={narration} />
        <RuleGrid items={ruleItems} playing={narration.playing} activeRule={activeRule} onPlay={narration.playRuleCard} />
      </section>
    </ModalDialog>
  );
}
