import { useEffect, useRef } from "react";

/** Starts each new question on its heading, so it is read out and Tab goes on to the answers. */
export function useQuestionFocus(question: string) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), [question]);
  return heading;
}
