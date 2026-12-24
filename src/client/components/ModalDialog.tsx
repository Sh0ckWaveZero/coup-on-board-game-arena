import { useLayoutEffect, useRef, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode, type SyntheticEvent } from "react";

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
  /** Inline custom properties for the card, e.g. `{ "--role-color": color }`. */
  style?: CSSProperties;
  children: ReactNode;
}

function isOnBackdrop(event: ReactPointerEvent<HTMLDialogElement>, dialog: HTMLDialogElement | null): boolean {
  if (!dialog) return false;
  const rect = dialog.getBoundingClientRect();
  return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
}

interface ShownModal {
  dialog: HTMLDialogElement;
  dismiss?: () => void;
  layer: "default" | "top";
  /** Close events caused by re-stacking the dialog, which must not dismiss it. */
  expectedCloseEvents: number;
}

/**
 * Modal dialogs currently shown, bottom-most first. Browsers raise `cancel` for a whole stack of
 * dialogs on the bottom-most one, so an Escape press is always routed to the top of this stack.
 */
const shownModals: ShownModal[] = [];

/**
 * Native modal <dialog> shell. Rendering it means "open": it is shown modally on mount and
 * closed right before unmount, so React state stays the single source of truth.
 * Everything outside a modal dialog is inert, focus is trapped inside, and Escape fires "cancel".
 * The backdrop is the ::backdrop pseudo-element; presses on it reach this element as pointer events.
 */
export function ModalDialog({ className, labelledBy, label, backdrop = "default", layer = "default", onDismiss, style, children }: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const layerRef = useRef(layer);
  const shownRef = useRef<ShownModal | null>(null);
  const closingRef = useRef(false);
  const pressedOnBackdropRef = useRef(false);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    closingRef.current = false;
    if (!dialog.open) dialog.showModal();
    const shown: ShownModal = { dialog, layer: layerRef.current, expectedCloseEvents: 0 };
    shownRef.current = shown;
    shownModals.push(shown);
    // The browser stacks modal dialogs in opening order. Re-showing a "top" modal moves it back
    // above an ordinary one that was opened after it.
    if (shown.layer === "default") {
      const raised = shownModals.filter((other) => other !== shown && other.layer === "top");
      for (const other of raised) {
        if (!other.dialog.open) continue;
        other.expectedCloseEvents += 1;
        other.dialog.close();
        other.dialog.showModal();
      }
      raised.forEach((other) => shownModals.splice(shownModals.indexOf(other), 1));
      shownModals.push(...raised);
    }
    return () => {
      closingRef.current = true;
      const index = shownModals.indexOf(shown);
      if (index >= 0) shownModals.splice(index, 1);
      if (dialog.open) dialog.close();
      // The control that opened it may be gone by now; without this the keyboard starts over from the top of the page.
      if (document.activeElement !== document.body) return;
      const below = shownModals[shownModals.length - 1]?.dialog.querySelector<HTMLElement>("button:not(:disabled)");
      (below ?? document.getElementById("main-content"))?.focus({ preventScroll: true });
    };
  }, []);

  // Keep the stack entry on the latest props.
  useLayoutEffect(() => {
    layerRef.current = layer;
    if (!shownRef.current) return;
    shownRef.current.dismiss = onDismiss;
    shownRef.current.layer = layer;
  });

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
    shownModals[shownModals.length - 1]?.dismiss?.();
  };

  const onClose = (event: SyntheticEvent<HTMLDialogElement>) => {
    // A native close that came neither from unmount nor from re-stacking (e.g. Chromium double-Escape or method="dialog"): re-sync.
    if (closingRef.current) return;
    const shown = shownRef.current;
    if (shown && shown.expectedCloseEvents > 0) {
      shown.expectedCloseEvents -= 1;
      return;
    }
    if (!onDismiss) {
      const dialog = dialogRef.current;
      if (dialog && !dialog.open) dialog.showModal();
      return;
    }
    closingRef.current = true;
    onDismiss();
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
