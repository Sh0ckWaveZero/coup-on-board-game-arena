import { useEffect, useRef, useState } from "react";

/** The step where a targeted action asks for its target. Moves the scroll position and the focus along with it. */
export function useTargetStep({ selectedTarget, canTarget, onSelectTarget }: {
  selectedTarget: string;
  canTarget: boolean;
  onSelectTarget: (id: string) => void;
}) {
  const [targetStep, setTargetStep] = useState(Boolean(selectedTarget));
  const picking = canTarget && targetStep;
  const body = useRef<HTMLDivElement>(null);
  const previousStep = useRef(picking);
  useEffect(() => {
    if (previousStep.current === picking) return;
    previousStep.current = picking;
    const panel = body.current;
    if (!panel) return;
    panel.scrollTop = 0;
    panel.querySelector<HTMLElement>(picking ? ".target-picker__nav button" : ".action-card.is-selected")?.focus();
  }, [picking]);

  function backToActions() {
    onSelectTarget("");
    setTargetStep(false);
  }

  return { picking, body, backToActions, openTargets: () => setTargetStep(true) };
}
