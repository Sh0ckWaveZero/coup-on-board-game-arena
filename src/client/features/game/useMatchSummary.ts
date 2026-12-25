import { useMemo, useState } from "react";
import type { GameView } from "../../../shared/engine";
import { buildMatchSummary, type TimelineTab } from "./matchRecap";

const RECAP_OPEN_KEY = "court-recap-open";

export function useMatchSummary(game: GameView) {
  const [timelineTab, setTimelineTab] = useState<TimelineTab>("key");
  const [open, setOpen] = useState(() => localStorage.getItem(RECAP_OPEN_KEY) !== "false");
  const summary = useMemo(() => buildMatchSummary(game), [game]);
  const rememberOpen = (next: boolean) => {
    setOpen(next);
    localStorage.setItem(RECAP_OPEN_KEY, String(next));
  };
  const timelineItems = timelineTab === "key" ? summary.keyMoments : summary.allEvents;
  return { summary, timelineTab, setTimelineTab, timelineItems, open, rememberOpen };
}
