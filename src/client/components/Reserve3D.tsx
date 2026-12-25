import { useReserveCanvas } from "./useReserveCanvas";

export function Reserve3D({
  coins = null,
  reduceMotion = false,
  active = true,
  className = "",
}: {
  coins?: number | null;
  reduceMotion?: boolean;
  active?: boolean;
  className?: string;
}) {
  const { hostRef, canvasRef } = useReserveCanvas({ coins, reduceMotion, active });
  return (
    <span ref={hostRef} className={`reserve-3d-host${className ? ` ${className}` : ""}`} aria-hidden="true">
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />
    </span>
  );
}
