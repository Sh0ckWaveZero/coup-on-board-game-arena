import { useLayoutEffect, useRef, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode, type SyntheticEvent } from "react";

interface ModalDialogProps {
  /** Classes of the modal card itself, e.g. "card-dialog-modal profile-modal is-entering". */
  className: string;
  labelledBy?: string;
  label?: string;
  /** "danger" tints the backdrop (assassination / coup threats). */
  backdrop?: "default" | "danger";
  /**
   * Called when the user presses Escape, or presses and releases on the backdrop.
   * Omit for dialogs that must only close through their own buttons.
   */
  onDismiss?: () => void;
  /** Inline custom properties for the card, e.g. `{ "--role-color": color }`. */
  style?: CSSProperties;
  children: ReactNode;
}

function isOnBackdrop(event: ReactPointerEvent<HTMLDialogElement>, dialog: HTMLDialogElement | null): boolean {
  if (!dialog) return false;
  const rect = dialog.getBoundingClientRect();
  return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
}

/**
 * Native modal <dialog> shell. Rendering it means "open": it is shown modally on mount and
 * closed right before unmount, so React state stays the single source of truth.
 * Everything outside a modal dialog is inert, focus is trapped inside, and Escape fires "cancel".
 * The backdrop is the ::backdrop pseudo-element; presses on it reach this element as pointer events.
 */
export function ModalDialog({ className, labelledBy, label, backdrop = "default", onDismiss, style, children }: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closingRef = useRef(false);
  const pressedOnBackdropRef = useRef(false);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    closingRef.current = false;
    if (!dialog.open) dialog.showModal();
    return () => {
      closingRef.current = true;
      if (dialog.open) dialog.close();
    };
  }, []);

  const onPointerDown = (event: ReactPointerEvent<HTMLDialogElement>) => {
    pressedOnBackdropRef.current = event.isPrimary && event.button === 0 && isOnBackdrop(event, dialogRef.current);
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDialogElement>) => {
    if (!pressedOnBackdropRef.current || !onDismiss) return;
    pressedOnBackdropRef.current = false;
    if (isOnBackdrop(event, dialogRef.current)) onDismiss();
  };

  const onCancel = (event: SyntheticEvent<HTMLDialogElement>) => {
    // Keep React in control: the dialog goes away when the parent stops rendering it.
    event.preventDefault();
    onDismiss?.();
  };

  const onClose = (event: SyntheticEvent<HTMLDialogElement>) => {
    // A native close that did not come from unmount (e.g. a method="dialog" submit): re-sync.
    if (closingRef.current) return;
    closingRef.current = true;
    onDismiss?.();
  };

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
