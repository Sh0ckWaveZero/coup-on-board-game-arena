import { ALL_ROLE_IDS, type Lang } from "../../../shared/engine";
import { m } from "../../../paraglide/messages";
import rulesEnAudioAsset from "../../assets/rules-en.mp3";
import rulesThAudioAsset from "../../assets/rules-th.mp3";

export const rulesAudioUrls: Record<Lang, string> = {
  th: new URL(rulesThAudioAsset, import.meta.url).href,
  en: new URL(rulesEnAudioAsset, import.meta.url).href,
};

export type ChapterId = "overview" | "actions" | "bluff" | "prove" | "block" | "factions" | "reserve" | "inquisitor";

export interface RuleChapter {
  id: ChapterId;
  ruleNumbers: readonly string[];
  startSec: number;
  endSec: number;
}

export const RULES_TRACKS: Record<Lang, { classicEndSec: number; chapters: readonly RuleChapter[] }> = {
  th: {
    classicEndSec: 150.66,
    chapters: [
      { id: "overview", ruleNumbers: [], startSec: 0, endSec: 25.02 },
      { id: "actions", ruleNumbers: ["01"], startSec: 25.02, endSec: 77.55 },
      { id: "bluff", ruleNumbers: ["02"], startSec: 77.55, endSec: 97.14 },
      { id: "prove", ruleNumbers: ["03"], startSec: 97.14, endSec: 118.09 },
      { id: "block", ruleNumbers: ["04"], startSec: 118.09, endSec: 150.66 },
      { id: "factions", ruleNumbers: ["05"], startSec: 150.66, endSec: 171.55 },
      { id: "reserve", ruleNumbers: ["06"], startSec: 171.55, endSec: 194.94 },
      { id: "inquisitor", ruleNumbers: ["07"], startSec: 194.94, endSec: 206.3 },
    ],
  },
  en: {
    classicEndSec: 107.73,
    chapters: [
      { id: "overview", ruleNumbers: [], startSec: 0, endSec: 17.71 },
      { id: "actions", ruleNumbers: ["01"], startSec: 17.71, endSec: 58.1 },
      { id: "bluff", ruleNumbers: ["02"], startSec: 58.1, endSec: 70.27 },
      { id: "prove", ruleNumbers: ["03"], startSec: 70.27, endSec: 86.7 },
      { id: "block", ruleNumbers: ["04"], startSec: 86.7, endSec: 107.73 },
      { id: "factions", ruleNumbers: ["05"], startSec: 107.73, endSec: 124.49 },
      { id: "reserve", ruleNumbers: ["06"], startSec: 124.49, endSec: 142.93 },
      { id: "inquisitor", ruleNumbers: ["07"], startSec: 142.93, endSec: 152.58 },
    ],
  },
};

// Seconds in the original rules recordings. The same character can recur in different chapters.
export const GUIDE_CARDS = [...ALL_ROLE_IDS, "loyalist", "reformist", "reserve"] as const;
export type RoleCue = readonly [start: number, end: number, role: (typeof GUIDE_CARDS)[number]];
export const ROLE_CUES: Record<Lang, readonly RoleCue[]> = {
  th: [
    [41.1, 43.2, "duke"],
    [60, 62.95, "duke"],
    [62.95, 67.25, "assassin"],
    [67.25, 71.4, "captain"],
    [71.4, 77.55, "ambassador"],
    [123, 127, "duke"],
    [130.65, 133, "contessa"],
    [135.85, 136.95, "captain"],
    [136.95, 139.5, "ambassador"],
    [155, 179.1, "loyalist"],
    [159, 179.1, "reformist"],
    [179.1, 182.65, "reserve"],
    [182.65, 194.94, "duke"],
    [194.94, 206.3, "inquisitor"],
    [197.25, 198.85, "ambassador"],
  ],
  en: [
    [28.55, 30.25, "duke"],
    [44.75, 47.05, "duke"],
    [47.05, 50.4, "assassin"],
    [50.4, 53.85, "captain"],
    [53.85, 58.1, "ambassador"],
    [90, 92, "duke"],
    [94, 96, "contessa"],
    [96.4, 97.2, "captain"],
    [97.2, 99, "ambassador"],
    [111.25, 130.5, "loyalist"],
    [114.3, 130.5, "reformist"],
    [130.5, 134.65, "reserve"],
    [134.65, 142.93, "duke"],
    [143.6, 152.58, "inquisitor"],
    [145.3, 146.65, "ambassador"],
  ],
};

export function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function narrationButtonLabel(loading: boolean, playing: boolean, currentTime: number): string {
  if (loading) return m["rules.narration_loading"]();
  if (playing) return m["rules.narration_pause"]();
  if (currentTime > 0.5) return m["rules.narration_resume"]();
  return m["rules.narration_listen"]();
}
