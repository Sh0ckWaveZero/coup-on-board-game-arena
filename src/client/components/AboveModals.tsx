import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTopLayer, useTopModal } from "./useModalDialog";

/**
 * Keeps content visible and usable while a modal is open. Everything outside a modal dialog is inert, so the
 * content is rendered inside the top one, and as a popover it is neither clipped nor moved by the dialog.
 */
export function AboveModals({ className, children }: { className: string; children: ReactNode }) {
  const { dialog, version } = useTopModal();
  return createPortal(<TopLayer key={version} className={className}>{children}</TopLayer>, dialog ?? document.body);
}

function TopLayer({ className, children }: { className: string; children: ReactNode }) {
  const ref = useTopLayer();
  return <div ref={ref} popover="manual" className={`top-layer ${className}`}>{children}</div>;
}
