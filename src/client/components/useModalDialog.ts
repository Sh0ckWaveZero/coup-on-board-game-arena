import { flushSync } from "react-dom";
import { useLayoutEffect, useRef, useSyncExternalStore, type PointerEvent as ReactPointerEvent, type SyntheticEvent } from "react";

function isOnBackdrop(event: ReactPointerEvent<HTMLDialogElement>, dialog: HTMLDialogElement | null): boolean {
  if (!dialog) return false;
  const rect = dialog.getBoundingClientRect();
  return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
}

/** Where focus goes when no dialog is left: the page, or the phone chat while that covers it. */
const PAGE_FOCUS = "#main-content:not([inert]), .chat-drawer[aria-modal] .chat-drawer__close";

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

/** `version` changes on every re-stacking, because a dialog that is shown again covers older top-layer content. */
let topModal: { dialog: HTMLDialogElement | null; version: number } = { dialog: null, version: 0 };
const topModalListeners = new Set<() => void>();

function publishTopModal() {
  topModal = { dialog: shownModals.at(-1)?.dialog ?? null, version: topModal.version + 1 };
  topModalListeners.forEach((listener) => listener());
}

function subscribeTopModal(listener: () => void) {
  topModalListeners.add(listener);
  return () => topModalListeners.delete(listener);
}

/** The modal the player can interact with, or null while none is open. */
export function useTopModal() {
  return useSyncExternalStore(subscribeTopModal, () => topModal);
}

/** Opens the dialog on mount and closes it on unmount, and routes backdrop presses to `onDismiss` and Escape to `onEscape`. */
export function useModalDialog(layer: "default" | "top", onDismiss: (() => void) | undefined, onEscape: (() => void) | undefined) {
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
    publishTopModal();
    return () => {
      closingRef.current = true;
      const index = shownModals.indexOf(shown);
      if (index >= 0) shownModals.splice(index, 1);
      if (dialog.open) dialog.close();
      publishTopModal();
      // The control that opened it may be gone by now; without this the keyboard starts over from the top of the page.
      if (document.activeElement !== document.body) return;
      const below = shownModals.at(-1)?.dialog.querySelector<HTMLElement>("button:not(:disabled)");
      (below ?? document.querySelector<HTMLElement>(PAGE_FOCUS))?.focus({ preventScroll: true });
    };
  }, []);

  // Keep the stack entry on the latest props.
  useLayoutEffect(() => {
    layerRef.current = layer;
    if (!shownRef.current) return;
    shownRef.current.dismiss = onEscape;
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
    shownModals.at(-1)?.dismiss?.();
  };

  const onClose = (event: SyntheticEvent<HTMLDialogElement>) => {
    // A native close that came neither from unmount nor from re-stacking (e.g. Chromium double-Escape or method="dialog"): re-sync.
    if (closingRef.current) return;
    const shown = shownRef.current;
    if (shown && shown.expectedCloseEvents > 0) {
      shown.expectedCloseEvents -= 1;
      return;
    }
    if (onEscape) flushSync(onEscape);
    // Still rendered: there is no way out of this dialog, or Escape only stepped back inside it.
    const dialog = dialogRef.current;
    if (!closingRef.current && dialog && !dialog.open) dialog.showModal();
  };

  return { dialogRef, onPointerDown, onPointerUp, onCancel, onClose };
}

/** Shows its element in the top layer as soon as it is mounted. */
export function useTopLayer() {
  const ref = useRef<HTMLDivElement>(null);
  // Browsers without popovers keep it as a fixed element, which still works while no modal is open.
  useLayoutEffect(() => {
    if (ref.current?.isConnected) ref.current.showPopover?.();
  }, []);
  return ref;
}
