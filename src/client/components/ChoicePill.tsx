import type { ComponentProps } from "react";

export function ChoicePill({ selected, ...props }: ComponentProps<"button"> & { selected: boolean }) {
  return <button type="button" className={`choice-pill${selected ? " is-selected" : ""}`} aria-pressed={selected} {...props} />;
}
