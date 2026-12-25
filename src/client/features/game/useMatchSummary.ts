import { useMemo, useState } from "react";
import type { GameView } from "../../../shared/engine";
import { buildMatchSummary, type TimelineTab } from "./matchRecap";

export function useMatchSummary(game: GameView) {
  const [timelineTab, setTimelineTab] = useState<TimelineTab>("key");
  const summary = useMemo(() => buildMatchSummary(game), [game]);
  const timelineItems = timelineTab === "key" ? summary.keyMoments : summary.allEvents;
  return { summary, timelineTab, setTimelineTab, timelineItems };
}
