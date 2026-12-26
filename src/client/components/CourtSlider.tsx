import type { ComponentPropsWithoutRef, CSSProperties } from "react";

type SliderProps = Omit<ComponentPropsWithoutRef<"input">, "type" | "min" | "max" | "value"> & {
  value: number;
  max?: number;
};

export function CourtSlider({ value, max = 100, className = "", ...props }: SliderProps) {
  const fill = max > 0 ? Math.min(100, Math.max(0, value / max * 100)) : 0;
  return (
    <input
      {...props}
      className={`court-slider ${className}`}
      type="range"
      min={0}
      max={max}
      value={value}
      style={{ "--fill": `${fill}%` } as CSSProperties}
    />
  );
}
