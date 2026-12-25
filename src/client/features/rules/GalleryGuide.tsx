import { Pause, Volume2 } from "lucide-react";
import { createPortal } from "react-dom";
import type { Lang } from "../../../shared/engine";
import { FactionCard, RoleCard, TreasuryReserveCard } from "../../components/RoleCard";
import { formatClock, GUIDE_CARDS, narrationButtonLabel, ROLE_CUES, type RoleCue } from "./narration";
import { useRulesNarration } from "./useRulesNarration";

function GuideCard({ role, lang, active = true }: { role: RoleCue[2]; lang: Lang; active?: boolean }) {
  if (role === "reserve") return <TreasuryReserveCard coins={null} lang={lang} active={active} />;
  if (role === "loyalist" || role === "reformist") {
    return (
      <div className="guide-faction">
        <FactionCard faction={role} lang={lang} />
        <span>{role === "loyalist" ? "Loyalist" : "Reformist"}</span>
      </div>
    );
  }
  return <RoleCard role={role} lang={lang} compact reduceMotion />;
}

export function NarratedRoles({ lang, seconds }: { lang: Lang; seconds: number }) {
  const cues = ROLE_CUES[lang].filter(([start, end]) => seconds >= start && seconds < end);
  return (
    <div className="narrated-roles" role="status" aria-hidden={!cues.length}>
      {GUIDE_CARDS.map((role) => {
        const index = cues.findIndex((cue) => cue[2] === role);
        const side = index === 0 ? "left" : "right";
        return (
          <div key={role} className="narrated-slot" aria-hidden={index < 0} data-side={index >= 0 && cues.length > 1 ? side : undefined}>
            <GuideCard role={role} lang={lang} active={index >= 0} />
          </div>
        );
      })}
    </div>
  );
}

export function GalleryGuide({ lang, expanded }: { lang: Lang; expanded: boolean }) {
  const guide = useRulesNarration(lang, expanded);
  const cue = ROLE_CUES[lang].find(([start, end]) => guide.currentTime >= start && guide.currentTime < end);
  return (
    <>
      <button type="button" className="gallery-guide choice-pill" data-speaking={guide.playing ? cue?.[2] : undefined} onClick={guide.togglePlay}>
        {guide.playing ? <Pause size={16} /> : <Volume2 size={16} />}
        {narrationButtonLabel(guide.loading, guide.playing, guide.currentTime)}
        {guide.currentTime > 0 && <span>{formatClock(guide.currentTime)}</span>}
      </button>
      {(guide.playing || guide.currentTime > 0) && createPortal(<NarratedRoles lang={lang} seconds={guide.playing ? guide.currentTime : -1} />, document.body)}
    </>
  );
}
