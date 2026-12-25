import type { CSSProperties, ReactNode } from "react";
import { useModalDialog } from "./useModalDialog";

interface ModalDialogProps {
  /** Classes of the modal card itself, e.g. "card-dialog-modal profile-modal is-entering". */
  className: string;
  labelledBy?: string;
  label?: string;
  /** "danger" tints the backdrop (assassination / coup threats). */
  backdrop?: "default" | "danger";
  /**
   * "top" modals always sit above ordinary ones, even when an ordinary modal opens later
   * (the replacement-card ritual over the turn modal). Ordinary modals stack in opening order.
   */
  layer?: "default" | "top";
  /**
   * Called when the user presses Escape, or presses and releases on the backdrop.
   * Omit for dialogs that must only close through their own buttons.
   */
  onDismiss?: () => void;
  /** Escape alone, for a dialog that a stray press on the backdrop must not close. Defaults to `onDismiss`. */
  onEscape?: () => void;
  /** Inline custom properties for the card, e.g. `{ "--role-color": color }`. */
  style?: CSSProperties;
  children: ReactNode;
}

/**
 * Native modal <dialog> shell. Rendering it means "open": it is shown modally on mount and
 * closed right before unmount, so React state stays the single source of truth.
 * Everything outside a modal dialog is inert, focus is trapped inside, and Escape fires "cancel".
 * The backdrop is the ::backdrop pseudo-element; presses on it reach this element as pointer events.
 */
export function ModalDialog({ className, labelledBy, label, backdrop = "default", layer = "default", onDismiss, onEscape = onDismiss, style, children }: ModalDialogProps) {
  const { dialogRef, onPointerDown, onPointerUp, onCancel, onClose } = useModalDialog(layer, onDismiss, onEscape);
  return (
    <dialog
      ref={dialogRef}
      className={"modal-dialog " + className}
      style={style}
      data-backdrop={backdrop}
      aria-labelledby={labelledBy}
      aria-label={label}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onCancel={onCancel}
      onClose={onClose}
    >
      {children}
    </dialog>
  );
}
